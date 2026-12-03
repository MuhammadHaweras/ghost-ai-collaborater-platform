<?php

namespace Modules\Projects\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Modules\Projects\Database\Factories\SpecRunFactory;

#[Fillable(['project_id', 'requester_id', 'request_id', 'artifact_id', 'status', 'phase', 'failure_code', 'markdown_sha256', 'started_at', 'finished_at'])]
class SpecRun extends Model
{
    /** @use HasFactory<SpecRunFactory> */
    use HasFactory;

    public const ACTIVE_STATUSES = ['queued', 'running'];

    protected function casts(): array
    {
        return ['started_at' => 'datetime', 'finished_at' => 'datetime'];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function isActive(): bool
    {
        return in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public function artifactPath(): string
    {
        return "specs/{$this->project_id}/{$this->artifact_id}.md";
    }

    /** @return array{id: string, status: string, phase: string, createdAt: string, updatedAt: string, startedAt: ?string, finishedAt: ?string, failureCode: ?string, failureReason: ?string, specId: ?string} */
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
                'dispatch_unavailable' => 'The spec queue is unavailable. Try again shortly.',
                'access_revoked' => 'The requester no longer has access to this project.',
                'empty_canvas' => 'Add at least one node to the canvas and wait for it to save.',
                'canvas_unavailable' => 'The saved canvas could not be read. Check that the room is live and the canvas is saved, then try again.',
                'generation_failed' => 'AI could not generate a Markdown spec. Try again shortly.',
                'provider_overloaded' => 'Gemini is temporarily overloaded. Try again shortly.',
                'storage_unavailable' => 'The spec could not be saved. Try again shortly.',
                'worker_timeout' => 'The spec run timed out. Try again shortly.',
                default => null,
            },
            'specId' => $this->status === 'completed' ? $this->artifact_id : null,
        ];
    }
}
