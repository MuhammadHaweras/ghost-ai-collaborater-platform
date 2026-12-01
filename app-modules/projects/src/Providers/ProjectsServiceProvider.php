<?php

namespace Modules\Projects\Providers;

use Illuminate\Support\ServiceProvider;
use Inertia\ExceptionResponse;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class ProjectsServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Inertia::handleExceptionsUsing(function (ExceptionResponse $response): ?ExceptionResponse {
            $status = $response->statusCode();

            if (! $response->request->routeIs('projects.show') || $response->request->expectsJson()) {
                return null;
            }

            if (! in_array($status, [Response::HTTP_FORBIDDEN, Response::HTTP_NOT_FOUND], true)) {
                return null;
            }

            Inertia::pullFlashed($response->request);

            return $response->render('ProjectWorkspaceError', [
                'status' => $status,
                'editorUrl' => route('editor', absolute: false),
                'verificationUrl' => $status === Response::HTTP_FORBIDDEN && $response->request->user()?->hasVerifiedEmail() === false
                    ? route('verification.notice', absolute: false)
                    : null,
            ]);
        });
    }
}
