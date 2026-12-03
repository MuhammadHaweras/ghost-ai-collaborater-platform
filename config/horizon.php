<?php

return [
    'middleware' => ['web', 'auth'],

    'waits' => [
        'redis:ai' => 60,
    ],

    'defaults' => [
        'design-agent' => [
            'connection' => 'redis',
            'queue' => ['ai'],
            'balance' => 'simple',
            'maxProcesses' => 2,
            'memory' => 256,
            'timeout' => 130,
        ],
    ],

    'environments' => [
        '*' => [
            'design-agent' => ['maxProcesses' => 2],
        ],
    ],
];
