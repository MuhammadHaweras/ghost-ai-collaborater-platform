<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('spec_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('requester_id')->nullable()->constrained('users')->nullOnDelete();
            $table->uuid('request_id');
            $table->uuid('artifact_id')->unique();
            $table->enum('status', ['queued', 'running', 'completed', 'failed']);
            $table->enum('phase', ['queued', 'reading', 'generating', 'saving', 'completed', 'failed']);
            $table->string('failure_code')->nullable();
            $table->string('markdown_sha256', 64)->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'requester_id', 'request_id']);
            $table->index(['project_id', 'id']);
            $table->unique(['project_id', 'id', 'artifact_id']);
        });

        DB::statement("CREATE UNIQUE INDEX spec_runs_one_active_per_project ON spec_runs (project_id) WHERE status IN ('queued', 'running')");

        Schema::create('project_specs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('spec_run_id')->unique();
            $table->foreign(['project_id', 'spec_run_id', 'id'])->references(['project_id', 'id', 'artifact_id'])->on('spec_runs')->cascadeOnDelete();
            $table->string('object_key')->unique();
            $table->string('filename');
            $table->timestamp('created_at');
            $table->index(['project_id', 'created_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_specs');
        Schema::dropIfExists('spec_runs');
    }
};
