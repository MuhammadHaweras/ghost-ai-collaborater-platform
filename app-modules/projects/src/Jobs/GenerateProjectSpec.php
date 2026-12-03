<?php

namespace Modules\Projects\Jobs;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\Client\RequestException;
use Illuminate\Queue\Middleware\WithoutOverlapping;
use Illuminate\Queue\TimeoutExceededException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Laravel\Ai\Exceptions\ProviderOverloadedException;
use League\Flysystem\FilesystemException;
use League\Flysystem\UnableToReadFile;
use Modules\Projects\Ai\SpecAgent;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;
use Modules\Projects\Models\SpecRun;
use Modules\Projects\Services\ProjectRoomDesignClient;
use Modules\Projects\Services\ProjectSpecFiles;
use Modules\Projects\Services\ProjectSpecRuns;
use RuntimeException;
use Throwable;

class GenerateProjectSpec implements ShouldQueue
{
    use Queueable;

    public int $tries = 20;

    public int $maxExceptions = 4;

    public int $timeout = 120;

    public bool $failOnTimeout = true;

    /** @var list<int> */
    public array $backoff = [5, 15, 30];

    public function __construct(public int $runId)
    {
        $this->onConnection('redis')->onQueue('ai');
    }

    /** @return list<WithoutOverlapping> */
    public function middleware(): array
    {
        return [(new WithoutOverlapping((string) $this->runId))->releaseAfter(15)->expireAfter(130)];
    }

    public function handle(ProjectSpecRuns $runs, ProjectRoomDesignClient $room, ProjectSpecFiles $files): void
    {
        $run = SpecRun::query()->find($this->runId);
        if (! $run?->isActive()) {
            return;
        }

        $project = $runs->accessibleProject($run);
        if ($project === null) {
            return;
        }

        if ($run->phase === 'saving' && $files->hasVerifiedArtifact($run)) {
            $runs->publish($run->id);

            return;
        }

        $input = $run->phase === 'queued' ? null : $files->source($run);
        if ($input === null) {
            if (in_array($run->phase, ['generating', 'saving'], true)) {
                $runs->fail($run->id, 'storage_unavailable');

                return;
            }

            if (! $runs->advance($run, 'reading')) {
                return;
            }

            $graph = $room->savedGraph($run->project_id);
            if ($graph === null) {
                $this->release(5);

                return;
            }

            if ($graph['nodes'] === []) {
                $runs->fail($run->id, 'empty_canvas');

                return;
            }

            $input = $this->specInput($project, $graph);
            $files->capture($run, $input);
        }

        if (! json_validate($input)) {
            throw UnableToReadFile::fromLocation($run->artifactPath(), 'The staged input is invalid.');
        }

        if (! $runs->advance($run, 'generating') || ! $runs->accessibleProject($run)) {
            return;
        }

        try {
            $markdown = trim((string) (new SpecAgent)->prompt(
                $input,
                provider: 'gemini',
                model: config('ai.spec_model') ?: null,
                timeout: 60,
            ));
        } catch (Throwable $exception) {
            Log::warning('The spec provider request failed.', ['run' => $run->id, 'exception' => $exception::class]);

            if ($exception instanceof ProviderOverloadedException) {
                throw ProviderOverloadedException::forProvider('gemini');
            }

            if ($exception instanceof RequestException && $exception->response->clientError()
                && ! in_array($exception->response->status(), [408, 429], true)) {
                $runs->fail($run->id, 'generation_failed');

                return;
            }

            throw new RuntimeException('The spec provider request failed.');
        }

        if (preg_match('/\A(?:\x60{3}|~{3})markdown\h*\R(.*)\R(?:\x60{3}|~{3})\z/is', $markdown, $fence) === 1) {
            $markdown = trim($fence[1]);
        }
        if ($markdown === '') {
            $runs->fail($run->id, 'generation_failed');

            return;
        }

        if (! $runs->advance($run, 'saving') || ! $runs->accessibleProject($run)) {
            return;
        }

        $run->update(['markdown_sha256' => hash('sha256', $markdown)]);
        $files->writeMarkdown($run, $markdown);
        $runs->publish($run->id);
    }

    public function failed(?Throwable $exception): void
    {
        $run = SpecRun::query()->find($this->runId);
        if ($run === null) {
            return;
        }

        $code = match (true) {
            $exception instanceof TimeoutExceededException => 'worker_timeout',
            $exception instanceof ProviderOverloadedException => 'provider_overloaded',
            $exception instanceof FilesystemException, $run->phase === 'saving' => 'storage_unavailable',
            $run->phase === 'generating' => 'generation_failed',
            default => 'canvas_unavailable',
        };

        app(ProjectSpecRuns::class)->fail($run->id, $code);
    }

    /** @param array{nodes: list<array<string, mixed>>, edges: list<array<string, mixed>>} $graph */
    private function specInput(Project $project, array $graph): string
    {
        $chat = $project->chatMessages()->latest('id')->limit(12)->get(['role', 'content'])->reverse()->values()
            ->map(fn (ProjectChatMessage $message): array => [
                'role' => $message->role,
                'content' => Str::limit($message->content, 1000),
            ]);

        return json_encode([
            'project' => $project->only(['name', 'description']),
            'graph' => $graph,
            'chat' => $chat,
        ], JSON_THROW_ON_ERROR);
    }
}
