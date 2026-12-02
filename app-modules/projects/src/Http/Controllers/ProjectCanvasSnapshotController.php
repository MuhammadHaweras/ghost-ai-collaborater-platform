<?php

namespace Modules\Projects\Http\Controllers;

use Aws\CommandInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use JsonException;
use League\Flysystem\FilesystemException;
use Modules\Projects\Models\Project;

class ProjectCanvasSnapshotController
{
    public function show(Project $project): JsonResponse|Response
    {
        if ($project->canvas_json_path === null) {
            return response()->noContent(headers: ['Cache-Control' => 'private, no-store']);
        }

        $path = $this->path($project);
        abort_unless($project->canvas_json_path === $path, 503, 'Canvas snapshot is unavailable.');

        try {
            $json = Storage::disk(config('collaboration.snapshot_disk'))->get($path);
        } catch (FilesystemException $exception) {
            report($exception);
            abort(503, 'Canvas snapshot is unavailable.');
        }

        $snapshot = $this->decodeSnapshot($json);
        abort_if($snapshot === null, 503, 'Canvas snapshot is unavailable.');

        return response()->json($snapshot, headers: ['Cache-Control' => 'private, no-store']);
    }

    public function update(Request $request, Project $project): Response
    {
        $snapshot = $this->decodeSnapshot($request->getContent());
        abort_if($snapshot === null, 422, 'Invalid canvas snapshot.');

        try {
            $project->getConnection()->transaction(function () use ($project, $snapshot): void {
                $project = Project::query()->lockForUpdate()->findOrFail($project->getKey());
                $path = $this->path($project);
                $stored = Storage::disk(config('collaboration.snapshot_disk'))->put(
                    $path,
                    json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES),
                    [
                        'ContentType' => 'application/json',
                        // R2 uses bucket-level privacy. PutObject lets the upload hook remove the ACL.
                        'mup_threshold' => PHP_INT_MAX,
                        'before_upload' => static function (CommandInterface $command): void {
                            unset($command['ACL']);
                        },
                    ],
                );
                abort_unless($stored, 503, 'Canvas snapshot could not be saved.');

                if ($project->canvas_json_path !== $path) {
                    abort_unless($project->update(['canvas_json_path' => $path]), 503, 'Canvas snapshot could not be saved.');
                }
            });
        } catch (FilesystemException $exception) {
            report($exception);
            abort(503, 'Canvas snapshot could not be saved.');
        }

        return response()->noContent(headers: ['Cache-Control' => 'private, no-store']);
    }

    private function path(Project $project): string
    {
        return 'canvas/'.$project->getKey().'.json';
    }

    /** @return array{version: 1, update: string}|null */
    private function decodeSnapshot(?string $json): ?array
    {
        if ($json === null) {
            return null;
        }

        try {
            $snapshot = json_decode($json, associative: true, depth: 8, flags: JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        if (! is_array($snapshot) || count($snapshot) !== 2
            || ($snapshot['version'] ?? null) !== 1 || ! is_string($snapshot['update'] ?? null)) {
            return null;
        }

        $update = base64_decode($snapshot['update'], strict: true);

        return $update !== false && strlen($update) >= 2 && base64_encode($update) === $snapshot['update']
            ? ['version' => 1, 'update' => $snapshot['update']]
            : null;
    }
}
