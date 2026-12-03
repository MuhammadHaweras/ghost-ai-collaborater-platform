<?php

namespace Modules\Projects\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Modules\Projects\Database\Factories\DesignRunFactory;

#[Fillable(['project_id', 'requester_id', 'request_id', 'prompt', 'status', 'phase', 'plan', 'summary', 'failure_code', 'started_at', 'finished_at'])]
class DesignRun extends Model
{
    /** @use HasFactory<DesignRunFactory> */
    use HasFactory;

    public const ACTIVE_STATUSES = ['queued', 'running'];

    protected function casts(): array
    {
        return ['plan' => 'array', 'started_at' => 'datetime', 'finished_at' => 'datetime'];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_id');
    }

    public function isActive(): bool
    {
        return in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    /** @return array{id: string, status: string, phase: string, createdAt: string, updatedAt: string, startedAt: ?string, finishedAt: ?string, failureCode: ?string, failureReason: ?string} */
    public function workspaceData(): array
    {
        return [
            'id' => (string) $this->id,
            'status' => $this->status,
            'phase' => $this->phase,
            'createdAt' => $this->created_at->toISOString(),
            'updatedAt' => $this->updated_at->toISOString(),
            'startedAt' => $this->started_at?->toISOString(),
            'finishedAt' => $this->finished_at?->toISOString(),
            'failureCode' => $this->failure_code,
            'failureReason' => match ($this->failure_code) {
                'dispatch_unavailable' => 'The design queue is unavailable. Try again shortly.',
                'access_revoked' => 'The requester no longer has access to this project.',
                'canvas_conflict' => 'The canvas changed while AI was working. Review the latest design and submit again.',
                'invalid_plan' => 'AI could not create a valid canvas plan. Try a more specific prompt.',
                'generation_failed' => 'AI could not generate a design. Try again shortly.',
                'room_unavailable' => 'AI could not reach the project canvas. Try again when the room is live.',
                'save_unconfirmed' => 'AI could not confirm the canvas save. Check the canvas before trying again.',
                'worker_timeout' => 'The design run timed out. Check the canvas before trying again.',
                default => null,
            },
        ];
    }
}
