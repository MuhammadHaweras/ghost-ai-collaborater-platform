<?php

namespace Modules\Projects\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;

class ProjectAiChatController
{
    private const PAGE_SIZE = 30;

    public function index(Request $request, Project $project): JsonResponse
    {
        $validated = $request->validate([
            'before' => ['sometimes', 'integer', 'min:1', 'prohibits:after'],
            'after' => ['sometimes', 'integer', 'min:1'],
        ]);
        $before = $validated['before'] ?? null;
        $after = $validated['after'] ?? null;
        $query = $project->chatMessages();
        if ($before !== null) {
            $query->where('id', '<', $before);
        }
        if ($after !== null) {
            $query->where('id', '>', $after);
        }

        $page = $query->orderBy('id', $after === null ? 'desc' : 'asc')->limit(self::PAGE_SIZE + 1)->get();
        $messages = $page->take(self::PAGE_SIZE);
        if ($after === null) {
            $messages = $messages->reverse()->values();
        }

        return response()->json([
            'messages' => $messages->map(fn (ProjectChatMessage $message): array => $message->workspaceData()),
            'previousCursor' => $after === null && $page->count() > self::PAGE_SIZE ? (string) $messages->first()->id : null,
            'latestCursor' => $messages->isEmpty() ? null : (string) $messages->last()->id,
            'hasMoreNewer' => $after !== null && $page->count() > self::PAGE_SIZE,
        ], headers: ['Cache-Control' => 'private, no-store']);
    }
}
