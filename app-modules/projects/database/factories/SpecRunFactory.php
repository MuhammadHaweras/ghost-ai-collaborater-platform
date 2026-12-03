<?php

namespace Modules\Projects\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\SpecRun;

/** @extends Factory<SpecRun> */
class SpecRunFactory extends Factory
{
    protected $model = SpecRun::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'requester_id' => fn (array $attributes): int => Project::query()->findOrFail($attributes['project_id'])->owner_id,
            'request_id' => fake()->uuid(),
            'artifact_id' => fake()->uuid(),
            'status' => 'queued',
            'phase' => 'queued',
        ];
    }

    public function completed(): static
    {
        return $this->state([
            'status' => 'completed',
            'phase' => 'completed',
            'started_at' => now(),
            'finished_at' => now(),
        ]);
    }
}
