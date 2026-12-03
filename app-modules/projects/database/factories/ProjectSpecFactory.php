<?php

namespace Modules\Projects\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\Projects\Models\ProjectSpec;
use Modules\Projects\Models\SpecRun;

/** @extends Factory<ProjectSpec> */
class ProjectSpecFactory extends Factory
{
    protected $model = ProjectSpec::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'spec_run_id' => SpecRun::factory()->completed(),
            'id' => fn (array $attributes): string => SpecRun::query()->findOrFail($attributes['spec_run_id'])->artifact_id,
            'project_id' => fn (array $attributes): int => SpecRun::query()->findOrFail($attributes['spec_run_id'])->project_id,
            'object_key' => fn (array $attributes): string => "specs/{$attributes['project_id']}/{$attributes['id']}.md",
            'filename' => 'project-spec.md',
            'created_at' => now(),
        ];
    }
}
