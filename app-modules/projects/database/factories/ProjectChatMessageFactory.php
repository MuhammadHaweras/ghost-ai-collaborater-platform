<?php

namespace Modules\Projects\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;

/** @extends Factory<ProjectChatMessage> */
class ProjectChatMessageFactory extends Factory
{
    protected $model = ProjectChatMessage::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'author_id' => null,
            'author_name' => 'AI Architect',
            'role' => 'assistant',
            'content' => fake()->sentence(),
        ];
    }
}
