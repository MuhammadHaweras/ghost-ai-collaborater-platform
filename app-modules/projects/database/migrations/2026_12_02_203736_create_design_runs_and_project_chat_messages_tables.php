<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('requester_id')->nullable()->constrained('users')->nullOnDelete();
            $table->uuid('request_id');
            $table->text('prompt');
            $table->enum('status', ['queued', 'running', 'completed', 'failed']);
            $table->enum('phase', ['queued', 'reading', 'generating', 'applying', 'saving', 'completed', 'failed']);
            $table->string('failure_code')->nullable();
            $table->json('plan')->nullable();
            $table->text('summary')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'requester_id', 'request_id']);
            $table->index(['project_id', 'id']);
        });

        DB::statement("CREATE UNIQUE INDEX design_runs_one_active_per_project ON design_runs (project_id) WHERE status IN ('queued', 'running')");

        Schema::create('project_chat_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('design_run_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name');
            $table->enum('role', ['user', 'assistant']);
            $table->text('content');
            $table->timestamp('created_at');
            $table->unique(['design_run_id', 'role']);
            $table->index(['project_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_chat_messages');
        Schema::dropIfExists('design_runs');
    }
};
