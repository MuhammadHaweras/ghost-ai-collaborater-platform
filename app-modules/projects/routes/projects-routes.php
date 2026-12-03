<?php

use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Support\Facades\Route;
use Modules\Projects\Http\Controllers\ProjectAiChatController;
use Modules\Projects\Http\Controllers\ProjectCanvasSnapshotController;
use Modules\Projects\Http\Controllers\ProjectCollaboratorController;
use Modules\Projects\Http\Controllers\ProjectController;
use Modules\Projects\Http\Controllers\ProjectDesignRunController;
use Modules\Projects\Http\Controllers\ProjectRoomTokenController;
use Modules\Projects\Http\Controllers\ProjectSpecController;
use Modules\Projects\Http\Controllers\ProjectSpecRunController;
use Modules\Projects\Http\Middleware\AuthenticateCollaborationService;
use Modules\Projects\Models\Project;

Route::middleware([AuthenticateCollaborationService::class, SubstituteBindings::class])
    ->prefix('internal/projects/{project}/canvas-snapshot')->where(['project' => '[1-9][0-9]*'])
    ->name('projects.canvas-snapshot.')->group(function (): void {
        Route::get('/', [ProjectCanvasSnapshotController::class, 'show'])->name('show');
        Route::put('/', [ProjectCanvasSnapshotController::class, 'update'])->name('update');
    });

Route::middleware(['web', 'auth'])->prefix('projects')->name('projects.')->group(function (): void {
    Route::get('/', [ProjectController::class, 'index'])->name('index')->can('viewAny', Project::class);
    Route::post('/', [ProjectController::class, 'store'])->name('store')->can('create', Project::class);
    Route::get('/{project}', [ProjectController::class, 'show'])->name('show')->can('view', 'project');
    Route::patch('/{project}', [ProjectController::class, 'update'])->name('update')->can('update', 'project');
    Route::delete('/{project}', [ProjectController::class, 'destroy'])->name('destroy')->can('delete', 'project');
    Route::get('/{project}/collaborators', [ProjectCollaboratorController::class, 'index'])->name('collaborators.index')->can('view', 'project');
    Route::post('/{project}/collaborators', [ProjectCollaboratorController::class, 'store'])->name('collaborators.store')->can('manageCollaborators', 'project');
    Route::delete('/{project}/collaborators/{collaborator}', [ProjectCollaboratorController::class, 'destroy'])
        ->whereNumber('collaborator')->name('collaborators.destroy')->can('manageCollaborators', 'project');
    Route::post('/{project}/design-runs', [ProjectDesignRunController::class, 'store'])->name('design-runs.store')->can('view', 'project');
    Route::get('/{project}/design-runs/current', [ProjectDesignRunController::class, 'current'])->name('design-runs.current')->can('view', 'project');
    Route::get('/{project}/ai-chat/messages', [ProjectAiChatController::class, 'index'])->name('ai-chat.index')->can('view', 'project');
    Route::post('/{project}/spec-runs', [ProjectSpecRunController::class, 'store'])->name('spec-runs.store')->can('view', 'project');
    Route::get('/{project}/spec-runs/current', [ProjectSpecRunController::class, 'current'])->name('spec-runs.current')->can('view', 'project');
    Route::get('/{project}/specs', [ProjectSpecController::class, 'index'])->name('specs.index')->can('view', 'project');
    Route::get('/{project}/specs/{spec}', [ProjectSpecController::class, 'show'])->whereUuid('spec')->name('specs.show')->can('view', 'project');
    Route::get('/{project}/specs/{spec}/download', [ProjectSpecController::class, 'download'])->whereUuid('spec')->name('specs.download')->can('view', 'project');
    Route::post('/{project}/room-token', ProjectRoomTokenController::class)->name('room-token')->can('view', 'project');
});
