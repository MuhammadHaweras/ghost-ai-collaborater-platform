<?php

namespace Modules\Projects\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Modules\Projects\Database\Factories\ProjectFactory;
use Modules\Projects\Enums\ProjectStatus;

#[Fillable(['owner_id', 'name', 'description', 'status', 'canvas_json_path'])]
class Project extends Model
{
    /** @use HasFactory<ProjectFactory> */
    use HasFactory;

    /** @return array{status: class-string<ProjectStatus>} */
    protected function casts(): array
    {
        return ['status' => ProjectStatus::class];
    }

    public function resolveRouteBinding(mixed $value, mixed $field = null): ?self
    {
        if (($field ?? $this->getRouteKeyName()) === $this->getKeyName() && filter_var($value, FILTER_VALIDATE_INT) === false) {
            return null;
        }

        return parent::resolveRouteBinding($value, $field);
    }

    /** @return BelongsTo<User, $this> */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    /** @return HasMany<DesignRun, $this> */
    public function designRuns(): HasMany
    {
        return $this->hasMany(DesignRun::class);
    }

    /** @return HasMany<SpecRun, $this> */
    public function specRuns(): HasMany
    {
        return $this->hasMany(SpecRun::class);
    }

    /** @return HasMany<ProjectSpec, $this> */
    public function specs(): HasMany
    {
        return $this->hasMany(ProjectSpec::class);
    }

    /** @return HasMany<ProjectChatMessage, $this> */
    public function chatMessages(): HasMany
    {
        return $this->hasMany(ProjectChatMessage::class);
    }

    /** @return HasMany<ProjectCollaborator, $this> */
    public function collaborators(): HasMany
    {
        return $this->hasMany(ProjectCollaborator::class);
    }
}
