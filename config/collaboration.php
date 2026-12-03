<?php

return [
    'secret' => env('COLLABORATION_SECRET'),
    'url' => env('COLLABORATION_URL', 'ws://localhost:1234'),
    'design_url' => env('COLLABORATION_DESIGN_URL', 'http://127.0.0.1:1234'),
    'design_secret' => env('COLLABORATION_DESIGN_SECRET'),
    'snapshot_secret' => env('COLLABORATION_SNAPSHOT_SECRET'),
    'snapshot_disk' => env('COLLABORATION_SNAPSHOT_DISK', 's3'),
];
