<?php

namespace Modules\Projects\Services;

use App\Models\User;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Modules\Projects\Jobs\GenerateProjectSpec;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\SpecRun;
use Throwable;

class ProjectSpecRuns
{
    public function __construct(private ProjectRoomDesignClient $room, private ProjectSpecFiles $files) {}

    /** @return array{run: SpecRun, created: bool} */
    public function submit(Project $project, User $requester, string $requestId): array
    {
        return DB::transaction(function () use ($project, $requester, $requestId): array {
            $project = Project::query()->lockForUpdate()->findOrFail($project->id);
            $existing = $project->specRuns()->where('requester_id', $requester->id)
                ->where('request_id', $requestId)->first();

            if ($existing !== null) {
                return ['run' => $existing, 'created' => false];
            }

            abort_if($project->specRuns()->whereIn('status', SpecRun::ACTIVE_STATUSES)->exists(), 409, 'A spec run is already active.');

            $run = $project->specRuns()->create([
                'requester_id' => $requester->id,
                'request_id' => $requestId,
                'artifact_id' => Str::uuid()->toString(),
                'status' => 'queued',
                'phase' => 'queued',
            ]);

            DB::afterCommit(function () use ($run): void {
                try {
                    Bus::dispatch(new GenerateProjectSpec($run->id));
                } catch (Throwable $exception) {
                    Log::warning('Could not dispatch project spec run.', ['run' => $run->id, 'exception' => $exception::class]);
                    $this->fail($run->id, 'dispatch_unavailable', onlyQueued: true);

                    return;
                }

                $this->room->notify($run->project_id, ['spec-run-changed']);
            });

            return ['run' => $run, 'created' => true];
        }, 3);
    }

    public function advance(SpecRun $run, string $phase): bool
    {
        $active = SpecRun::query()->whereKey($run->id)->whereIn('status', SpecRun::ACTIVE_STATUSES);
        if ($run->phase === $phase) {
            return $active->exists();
        }

        $updated = $active->update(['phase' => $phase, 'status' => 'running', 'started_at' => $run->started_at ?? now()]);
        if ($updated !== 1) {
            return false;
        }

        $run->refresh();
        $this->room->notify($run->project_id, ['spec-run-changed']);

        return $run->isActive();
    }

    public function accessibleProject(SpecRun $run): ?Project
    {
        $project = $run->project()->first();
        $requester = $run->requester()->first();
        if ($project && $requester && Gate::forUser($requester)->allows('view', $project)) {
            return $project;
        }

        $this->fail($run->id, 'access_revoked');

        return null;
    }

    public function publish(int $runId): void
    {
        DB::transaction(function () use ($runId): void {
            $run = SpecRun::query()->lockForUpdate()->find($runId);
            if (! $run?->isActive()) {
                return;
            }

            $project = $this->accessibleProject($run);
            if ($project === null) {
                return;
            }

            $slug = Str::slug(Str::limit($project->name, 100, '')) ?: 'project';
            $project->specs()->create([
                'id' => $run->artifact_id,
                'spec_run_id' => $run->id,
                'object_key' => $run->artifactPath(),
                'filename' => substr($slug, 0, 100).'-spec-'.substr($run->artifact_id, 0, 8).'.md',
            ]);
            $run->update(['status' => 'completed', 'phase' => 'completed', 'finished_at' => now(), 'markdown_sha256' => null]);

            DB::afterCommit(function () use ($run): void {
                $this->room->notify($run->project_id, ['spec-run-changed', 'specs-changed']);
                $this->files->removeSource($run);
            });
        }, 3);
    }

    public function fail(int $runId, string $code, bool $onlyQueued = false): void
    {
        DB::transaction(function () use ($runId, $code, $onlyQueued): void {
            $run = SpecRun::query()->lockForUpdate()->find($runId);
            if (! $run?->isActive() || ($onlyQueued && $run->status !== 'queued')) {
                return;
            }

            $run->update(['status' => 'failed', 'phase' => 'failed', 'failure_code' => $code, 'finished_at' => now()]);

            DB::afterCommit(function () use ($run): void {
                $this->room->notify($run->project_id, ['spec-run-changed']);
                if ($run->started_at !== null) {
                    $this->files->removeSource($run);
                }
            });
        }, 3);
    }
}
