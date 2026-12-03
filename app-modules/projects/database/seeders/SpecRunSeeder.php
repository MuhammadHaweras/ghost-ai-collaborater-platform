<?php

namespace Modules\Projects\Database\Seeders;

use Illuminate\Database\Seeder;
use Modules\Projects\Models\SpecRun;

class SpecRunSeeder extends Seeder
{
    public function run(): void
    {
        SpecRun::factory()->create([
            'status' => 'failed',
            'phase' => 'failed',
            'failure_code' => 'empty_canvas',
            'started_at' => now(),
            'finished_at' => now(),
        ]);
    }
}
