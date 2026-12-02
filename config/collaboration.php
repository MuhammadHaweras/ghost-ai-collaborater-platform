<?php

return [
    'secret' => env('COLLABORATION_SECRET'),
    'url' => env('COLLABORATION_URL', 'ws://localhost:1234'),
    'snapshot_secret' => env('COLLABORATION_SNAPSHOT_SECRET'),
    'snapshot_disk' => env('COLLABORATION_SNAPSHOT_DISK', 's3'),
];
