<?php

namespace Modules\Projects\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Projects\Models\Project;
use Modules\Projects\Services\ProjectDesignRuns;

class ProjectDesignRunController
{
    public function store(Request $request, Project $project, ProjectDesignRuns $runs): JsonResponse
    {
        $validated = $request->validate([
            'prompt' => ['required', 'string', 'max:4000'],
            'requestId' => ['required', 'uuid'],
        ]);

        ['run' => $run, 'created' => $created] = $runs->submit(
            $project, $request->user(), trim($validated['prompt']), strtolower($validated['requestId']),
        );

        return response()->json(
            ['run' => $run->refresh()->workspaceData()],
            $created ? 202 : 200,
            ['Cache-Control' => 'private, no-store'],
        );
    }

    public function current(Project $project): JsonResponse
    {
        $run = $project->designRuns()->orderByDesc('id')->first([
            'id', 'status', 'phase', 'failure_code', 'created_at', 'updated_at', 'started_at', 'finished_at',
        ]);

        return response()->json(
            ['run' => $run?->workspaceData()],
            headers: ['Cache-Control' => 'private, no-store'],
        );
    }
}
