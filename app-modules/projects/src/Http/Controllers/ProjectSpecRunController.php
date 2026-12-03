<?php

namespace Modules\Projects\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Projects\Models\Project;
use Modules\Projects\Services\ProjectSpecRuns;

class ProjectSpecRunController
{
    public function store(Request $request, Project $project, ProjectSpecRuns $runs): JsonResponse
    {
        $validated = $request->validate(['requestId' => ['required', 'uuid']]);
        ['run' => $run, 'created' => $created] = $runs->submit($project, $request->user(), strtolower($validated['requestId']));

        return response()->json(
            ['run' => $run->refresh()->workspaceData()],
            $created ? 202 : 200,
            ['Cache-Control' => 'private, no-store'],
        );
    }

    public function current(Project $project): JsonResponse
    {
        $run = $project->specRuns()->latest('id')->first();

        return response()->json(
            ['run' => $run?->workspaceData()],
            headers: ['Cache-Control' => 'private, no-store'],
        );
    }
}
