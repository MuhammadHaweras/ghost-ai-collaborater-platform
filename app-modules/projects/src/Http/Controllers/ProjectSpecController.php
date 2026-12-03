<?php

namespace Modules\Projects\Http\Controllers;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use League\Flysystem\FilesystemException;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectSpec;
use Modules\Projects\Services\ProjectSpecFiles;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProjectSpecController
{
    private const PAGE_SIZE = 20;

    private const PRIVATE_HEADERS = ['Cache-Control' => 'private, no-store'];

    public function index(Request $request, Project $project): JsonResponse
    {
        $validated = $request->validate(['cursor' => ['sometimes', 'uuid']]);
        $query = $project->specs();
        if (isset($validated['cursor'])) {
            $cursor = $project->specs()->findOrFail($validated['cursor']);
            $query->where(fn (Builder $older) => $older->where('created_at', '<', $cursor->created_at)
                ->orWhere(fn (Builder $sameTime) => $sameTime->where('created_at', $cursor->created_at)->where('id', '<', $cursor->id)));
        }
        $page = $query->orderByDesc('created_at')->orderByDesc('id')->limit(self::PAGE_SIZE + 1)->get();
        $specs = $page->take(self::PAGE_SIZE);

        return response()->json([
            'specs' => $specs->map(fn (ProjectSpec $spec): array => $spec->workspaceData()),
            'nextCursor' => $page->count() > self::PAGE_SIZE ? $specs->last()->id : null,
        ], headers: self::PRIVATE_HEADERS);
    }

    public function show(Request $request, Project $project, string $spec, ProjectSpecFiles $files): JsonResponse
    {
        $artifact = $project->specs()->findOrFail($spec);

        try {
            $markdown = $files->read($artifact->object_key);
        } catch (FilesystemException $exception) {
            report($exception);

            return $this->storageError();
        }

        if ($markdown === null) {
            return $this->missingFile();
        }

        $preview = ['markdown' => $markdown];
        if ($request->boolean('render')) {
            $preview['html'] = Str::markdown($markdown, [
                'html_input' => 'strip',
                'allow_unsafe_links' => false,
                'max_nesting_level' => 20,
                'max_delimiters_per_line' => 1000,
            ]);
        }

        return response()->json($preview, headers: self::PRIVATE_HEADERS);
    }

    public function download(Project $project, string $spec, ProjectSpecFiles $files): JsonResponse|StreamedResponse
    {
        $artifact = $project->specs()->findOrFail($spec);

        try {
            $stream = $files->stream($artifact->object_key);
        } catch (FilesystemException $exception) {
            report($exception);

            return $this->storageError();
        }

        if ($stream === null) {
            return $this->missingFile();
        }

        return response()->streamDownload(static function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                fclose($stream);
            }
        }, $artifact->filename, [
            ...self::PRIVATE_HEADERS,
            'Content-Type' => 'text/markdown; charset=UTF-8',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function missingFile(): JsonResponse
    {
        return response()->json(['message' => 'The spec file is missing.'], 404, self::PRIVATE_HEADERS);
    }

    private function storageError(): JsonResponse
    {
        return response()->json(['message' => 'Spec storage is temporarily unavailable. Try again shortly.'], 503, self::PRIVATE_HEADERS);
    }
}
