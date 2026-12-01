<?php

namespace Modules\Projects\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectCollaborator;

class ProjectCollaboratorController
{
    public function index(Project $project): JsonResponse
    {
        return $this->memberships($project);
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $email = $request->validate(['email' => ['required', 'string', 'email', 'max:255']])['email'];
        if (config('fortify.lowercase_usernames')) {
            $email = Str::lower($email);
        }

        if ($email === $request->user()->email) {
            throw ValidationException::withMessages(['email' => 'The project owner already has access.']);
        }

        $membership = $project->collaborators()->createOrFirst(['email' => $email]);

        if (! $membership->wasRecentlyCreated) {
            throw ValidationException::withMessages(['email' => 'This email already has access to the project.']);
        }

        return $this->memberships($project, 201);
    }

    public function destroy(Project $project, string $collaborator): JsonResponse
    {
        $id = filter_var($collaborator, FILTER_VALIDATE_INT);
        abort_if($id === false, 404);

        $project->collaborators()->findOrFail($id)->delete();

        return $this->memberships($project);
    }

    private function memberships(Project $project, int $status = 200): JsonResponse
    {
        $memberships = $project->collaborators()->orderBy('id')->get(['id', 'email']);
        $names = User::query()->whereIn('email', $memberships->pluck('email'))->pluck('name', 'email');
        $canManage = Gate::allows('manageCollaborators', $project);

        return response()->json([
            'canManage' => $canManage,
            'shareUrl' => $canManage ? route('projects.show', $project) : null,
            'collaborators' => $memberships->map(fn (ProjectCollaborator $membership): array => [
                'email' => $membership->email,
                'name' => $names->get($membership->email),
                'removeUrl' => $canManage ? route('projects.collaborators.destroy', [$project, $membership], absolute: false) : null,
            ]),
        ], $status, ['Cache-Control' => 'private, no-store']);
    }
}
