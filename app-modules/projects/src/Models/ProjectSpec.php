<?php

namespace Modules\Projects\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Modules\Projects\Database\Factories\ProjectSpecFactory;

#[Fillable(['id', 'project_id', 'spec_run_id', 'object_key', 'filename', 'created_at'])]
class ProjectSpec extends Model
{
    /** @use HasFactory<ProjectSpecFactory> */
    use HasFactory;

    public const UPDATED_AT = null;

    public $incrementing = false;

    protected $keyType = 'string';

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<SpecRun, $this> */
    public function specRun(): BelongsTo
    {
        return $this->belongsTo(SpecRun::class);
    }

    /** @return array{id: string, filename: string, createdAt: string, previewUrl: string, downloadUrl: string} */
    public function workspaceData(): array
    {
        $routeParameters = ['project' => $this->project_id, 'spec' => $this->id];

        return [
            'id' => $this->id,
            'filename' => $this->filename,
            'createdAt' => $this->created_at->toISOString(),
            'previewUrl' => route('projects.specs.show', $routeParameters, absolute: false),
            'downloadUrl' => route('projects.specs.download', $routeParameters, absolute: false),
        ];
    }
}
