<?php

namespace Modules\Projects\Policies;

use App\Models\User;
use Modules\Projects\Models\Project;

class ProjectPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, Project $project): bool
    {
        return $user->id === $project->owner_id
            || ($user->hasVerifiedEmail() && $project->collaborators()->where('email', $user->email)->exists());
    }

    public function create(User $user): bool
    {
        return true;
    }

    public function update(User $user, Project $project): bool
    {
        return $user->id === $project->owner_id;
    }

    public function delete(User $user, Project $project): bool
    {
        return $user->id === $project->owner_id;
    }

    public function manageCollaborators(User $user, Project $project): bool
    {
        return $user->id === $project->owner_id;
    }
}
