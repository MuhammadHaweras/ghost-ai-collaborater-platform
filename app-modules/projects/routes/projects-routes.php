<?php

use Illuminate\Support\Facades\Route;
use Modules\Projects\Http\Controllers\ProjectController;
use Modules\Projects\Models\Project;

Route::middleware(['web', 'auth'])->prefix('projects')->name('projects.')->group(function (): void {
    Route::get('/', [ProjectController::class, 'index'])->name('index')->can('viewAny', Project::class);
    Route::post('/', [ProjectController::class, 'store'])->name('store')->can('create', Project::class);
    Route::get('/{project}', [ProjectController::class, 'show'])->name('show')->can('view', 'project');
    Route::patch('/{project}', [ProjectController::class, 'update'])->name('update')->can('update', 'project');
    Route::delete('/{project}', [ProjectController::class, 'destroy'])->name('destroy')->can('delete', 'project');
});
