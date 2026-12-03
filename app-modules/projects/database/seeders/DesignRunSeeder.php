<?php

namespace Modules\Projects\Database\Seeders;

use Illuminate\Database\Seeder;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\ProjectChatMessage;

class DesignRunSeeder extends Seeder
{
    public function run(): void
    {
        $run = DesignRun::factory()->completed()->create(['prompt' => 'Design a small API with a database.']);
        $run->project->chatMessages()->create([
            'design_run_id' => $run->id,
            'author_id' => $run->requester_id,
            'author_name' => $run->requester->name,
            'role' => 'user',
            'content' => $run->prompt,
        ]);
        ProjectChatMessage::factory()->for($run->project)->create([
            'design_run_id' => $run->id,
            'content' => $run->summary,
        ]);
    }
}
