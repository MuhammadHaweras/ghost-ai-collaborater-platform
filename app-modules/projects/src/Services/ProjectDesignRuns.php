<?php

namespace Modules\Projects\Services;

use App\Models\User;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Modules\Projects\Jobs\GenerateProjectDesign;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;
use Throwable;

class ProjectDesignRuns
{
    public function __construct(private ProjectRoomDesignClient $room) {}

    /** @return array{run: DesignRun, created: bool} */
    public function submit(Project $project, User $requester, string $prompt, string $requestId): array
    {
        return DB::transaction(function () use ($project, $requester, $prompt, $requestId): array {
            $project = Project::query()->lockForUpdate()->findOrFail($project->id);
            $existing = $project->designRuns()->where('requester_id', $requester->id)
                ->where('request_id', $requestId)->first();

            if ($existing !== null) {
                abort_if($existing->prompt !== $prompt, 409, 'This request ID was already used for another prompt.');

                return ['run' => $existing, 'created' => false];
            }

            abort_if($project->designRuns()->whereIn('status', DesignRun::ACTIVE_STATUSES)->exists(), 409, 'A design run is already active.');

            $run = $project->designRuns()->create([
                'requester_id' => $requester->id,
                'request_id' => $requestId,
                'prompt' => $prompt,
                'status' => 'queued',
                'phase' => 'queued',
            ]);

            $project->chatMessages()->create([
                'design_run_id' => $run->id,
                'author_id' => $requester->id,
                'author_name' => $requester->name,
                'role' => 'user',
                'content' => $prompt,
            ]);

            DB::afterCommit(function () use ($run): void {
                try {
                    Bus::dispatch(new GenerateProjectDesign($run->id));
                } catch (Throwable $exception) {
                    Log::warning('Could not dispatch project design run.', ['run' => $run->id, 'exception' => $exception::class]);
                    $this->finish($run->id, 'dispatch_unavailable', onlyQueued: true);
                }

                $this->room->notify($run->project_id, ['design-run-changed', 'chat-messages-changed']);
            });

            return ['run' => $run, 'created' => true];
        }, 3);
    }

    public function advance(DesignRun $run, string $phase): bool
    {
        $active = DesignRun::query()->whereKey($run->id)->whereIn('status', DesignRun::ACTIVE_STATUSES);
        if ($run->phase === $phase) {
            return $active->exists();
        }

        $updated = $active->update(['phase' => $phase, 'status' => 'running', 'started_at' => $run->started_at ?? now()]);
        if ($updated !== 1) {
            return false;
        }

        $run->refresh();
        $this->room->notify($run->project_id, ['design-run-changed']);

        return $run->isActive();
    }

    public function complete(int $runId): void
    {
        $this->finish($runId, null);
    }

    public function fail(int $runId, string $code): void
    {
        $this->finish($runId, $code);
    }

    private function finish(int $runId, ?string $code, bool $onlyQueued = false): void
    {
        DB::transaction(function () use ($runId, $code, $onlyQueued): void {
            $run = DesignRun::query()->lockForUpdate()->find($runId);
            if (! $run?->isActive() || ($onlyQueued && $run->status !== 'queued')) {
                return;
            }

            $eventTypes = ['design-run-changed'];
            if ($code === null) {
                ProjectChatMessage::query()->firstOrCreate(
                    ['design_run_id' => $run->id, 'role' => 'assistant'],
                    ['project_id' => $run->project_id, 'author_name' => 'AI Architect', 'content' => $run->summary],
                );
                $eventTypes[] = 'chat-messages-changed';
            }

            $state = $code === null ? 'completed' : 'failed';
            $run->update(['status' => $state, 'phase' => $state, 'failure_code' => $code, 'finished_at' => now(), 'plan' => null]);

            DB::afterCommit(fn () => $this->room->notify($run->project_id, $eventTypes));
        }, 3);
    }
}
