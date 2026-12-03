<?php

namespace Modules\Projects\Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Modules\Projects\Models\ProjectSpec;
use Modules\Projects\Models\SpecRun;
use Modules\Projects\Services\ProjectSpecFiles;

class ProjectSpecSeeder extends Seeder
{
    public function run(ProjectSpecFiles $files): void
    {
        DB::transaction(function () use ($files): void {
            $run = SpecRun::factory()->completed()->create();
            $files->writeMarkdown($run, "# Example service\n\nThe API validates requests and stores results in its database.\n");
            ProjectSpec::factory()->for($run)->create(['filename' => 'example-service-spec.md']);
        });
    }
}
