<?php

namespace Modules\Projects\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\Project;

/** @extends Factory<DesignRun> */
class DesignRunFactory extends Factory
{
    protected $model = DesignRun::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'requester_id' => fn (array $attributes) => Project::query()->findOrFail($attributes['project_id'])->owner_id,
            'request_id' => fake()->uuid(),
            'prompt' => fake()->sentence(),
            'status' => 'queued',
            'phase' => 'queued',
        ];
    }

    public function completed(): static
    {
        return $this->state([
            'status' => 'completed',
            'phase' => 'completed',
            'summary' => 'Added an API and a database to the canvas.',
            'started_at' => now(),
            'finished_at' => now(),
        ]);
    }
}
