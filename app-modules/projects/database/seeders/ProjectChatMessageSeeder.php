<?php

namespace Modules\Projects\Database\Seeders;

use Illuminate\Database\Seeder;

class ProjectChatMessageSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(DesignRunSeeder::class);
    }
}
