<?php

namespace Modules\Projects\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Modules\Projects\Database\Factories\ProjectChatMessageFactory;

#[Fillable(['project_id', 'design_run_id', 'author_id', 'author_name', 'role', 'content'])]
class ProjectChatMessage extends Model
{
    /** @use HasFactory<ProjectChatMessageFactory> */
    use HasFactory;

    public const UPDATED_AT = null;

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return array{id: string, runId: ?string, authorName: string, role: string, content: string, createdAt: string} */
    public function workspaceData(): array
    {
        return [
            'id' => (string) $this->id,
            'runId' => $this->design_run_id === null ? null : (string) $this->design_run_id,
            'authorName' => $this->author_name,
            'role' => $this->role,
            'content' => $this->content,
            'createdAt' => $this->created_at->toISOString(),
        ];
    }
}
