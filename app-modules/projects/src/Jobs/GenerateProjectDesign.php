<?php

namespace Modules\Projects\Jobs;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\Client\RequestException;
use Illuminate\Queue\Middleware\WithoutOverlapping;
use Illuminate\Queue\TimeoutExceededException;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;
use Modules\Projects\Ai\DesignAgent;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Services\CanvasDesignPlan;
use Modules\Projects\Services\ProjectDesignRuns;
use Modules\Projects\Services\ProjectRoomDesignClient;
use RuntimeException;
use Throwable;

class GenerateProjectDesign implements ShouldQueue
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

    public function handle(ProjectDesignRuns $runs, ProjectRoomDesignClient $room, CanvasDesignPlan $validator): void
    {
        $run = DesignRun::query()->with(['project', 'requester'])->find($this->runId);

        if (! $run?->isActive()) {
            return;
        }

        $state = 'missing';
        if ($run->plan === null) {
            if (! $this->canDesign($run, $runs)) {
                return;
            }

            if (! $runs->advance($run, 'reading')) {
                return;
            }

            $graph = $room->graph($run->project_id);

            if (! $runs->advance($run, 'generating') || ! $this->canDesign($run, $runs)) {
                return;
            }

            try {
                $response = (new DesignAgent)->prompt(json_encode([
                    'prompt' => $run->prompt,
                    'project' => $run->project->only(['name', 'description']),
                    'graph' => $graph,
                ], JSON_THROW_ON_ERROR), provider: 'gemini', timeout: 60);
            } catch (Throwable $exception) {
                Log::warning('The design provider request failed.', ['run' => $run->id, 'exception' => $exception::class]);

                if ($exception instanceof RequestException && $exception->response->clientError()
                    && ! in_array($exception->response->status(), [408, 429], true)) {
                    $runs->fail($run->id, 'generation_failed');

                    return;
                }

                throw new RuntimeException('The design provider request failed.');
            }

            try {
                $plan = $validator->validate($run->id, $response['summary'] ?? null, $response['operations'] ?? null, $graph);
            } catch (InvalidArgumentException) {
                $runs->fail($run->id, 'invalid_plan');

                return;
            }

            $run->update(['plan' => $plan['operations'], 'summary' => $plan['summary']]);
        } else {
            // A retry may follow a room commit whose HTTP response was lost.
            $state = $room->status($run->project_id, $run->id);
        }
        if ($state === 'missing') {
            if (! $this->canDesign($run, $runs)) {
                return;
            }

            if (! $runs->advance($run, 'applying') || ! $this->canDesign($run, $runs)) {
                return;
            }

            $state = $room->apply($run->project_id, $run->id, $run->plan);
        }

        match ($state) {
            'saved' => $runs->complete($run->id),
            'conflict' => $runs->fail($run->id, 'canvas_conflict'),
            'invalid' => $runs->fail($run->id, 'invalid_plan'),
            default => $this->waitForSave($run, $runs),
        };
    }

    public function failed(?Throwable $exception): void
    {
        $run = DesignRun::query()->find($this->runId);
        if ($run === null) {
            return;
        }

        $code = $exception instanceof TimeoutExceededException ? 'worker_timeout' : match ($run->phase) {
            'generating' => $run->plan === null ? 'generation_failed' : 'room_unavailable',
            'saving' => 'save_unconfirmed',
            default => 'room_unavailable',
        };

        app(ProjectDesignRuns::class)->fail($run->id, $code);
    }

    private function canDesign(DesignRun $run, ProjectDesignRuns $runs): bool
    {
        $project = $run->project()->first();
        $requester = $run->requester()->first();
        if ($project && $requester && Gate::forUser($requester)->allows('view', $project)) {
            return true;
        }

        $runs->fail($run->id, 'access_revoked');

        return false;
    }

    private function waitForSave(DesignRun $run, ProjectDesignRuns $runs): void
    {
        if ($runs->advance($run, 'saving')) {
            $this->release(5);
        }
    }
}
