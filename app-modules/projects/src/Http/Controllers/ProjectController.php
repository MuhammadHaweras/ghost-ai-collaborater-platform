<?php

namespace Modules\Projects\Http\Controllers;

use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Modules\Projects\Enums\ProjectStatus;
use Modules\Projects\Models\Project;

class ProjectController
{
    public function index(Request $request): Response
    {
        return $this->renderEditor($request->user());
    }

    public function show(Request $request, Project $project): Response
    {
        return $this->renderEditor($request->user(), $project);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate(['name' => ['sometimes', 'required', 'string', 'max:255']]);

        $project = Project::create([
            'owner_id' => $request->user()->id,
            'name' => $validated['name'] ?? 'Untitled Project',
            'status' => ProjectStatus::Draft,
        ]);

        Inertia::flash('createdProjectId', $project->id);

        return to_route('projects.index');
    }

    public function update(Request $request, Project $project): RedirectResponse
    {
        $validated = $request->validate(['name' => ['required', 'string', 'max:255']]);

        Project::withoutTimestamps(fn (): bool => $project->update($validated));

        return to_route('projects.index');
    }

    public function destroy(Project $project): RedirectResponse
    {
        $project->delete();

        return to_route('projects.index');
    }

    private function renderEditor(User $user, ?Project $activeProject = null): Response
    {
        return Inertia::render('Editor', [
            'projects' => Project::query()
                ->whereBelongsTo($user, 'owner')
                ->orderBy('id')
                ->get(['id', 'name']),
            'sharedProjects' => $user->hasVerifiedEmail() ? Project::query()
                ->where('owner_id', '!=', $user->id)
                ->whereRelation('collaborators', 'email', $user->email)
                ->orderBy('id')
                ->get(['id', 'name']) : [],
            'activeProject' => $activeProject?->only(['id', 'name']),
            'workspace' => $activeProject ? [
                'collaboratorsUrl' => route('projects.collaborators.index', $activeProject, absolute: false),
                'roomTokenUrl' => route('projects.room-token', $activeProject, absolute: false),
                'designRunsUrl' => route('projects.design-runs.store', $activeProject, absolute: false),
                'currentDesignRunUrl' => route('projects.design-runs.current', $activeProject, absolute: false),
                'chatMessagesUrl' => route('projects.ai-chat.index', $activeProject, absolute: false),
                'specRunsUrl' => route('projects.spec-runs.store', $activeProject, absolute: false),
                'currentSpecRunUrl' => route('projects.spec-runs.current', $activeProject, absolute: false),
                'specsUrl' => route('projects.specs.index', $activeProject, absolute: false),
                'memberId' => (string) $user->id,
            ] : null,
        ]);
    }
}
