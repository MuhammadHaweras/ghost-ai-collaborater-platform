<?php

return [
    'default' => 'gemini',

    'spec_model' => env('GOOGLE_AI_SPEC_MODEL'),

    'providers' => [
        'gemini' => [
            'driver' => 'gemini',
            'key' => env('GOOGLE_AI_API_KEY'),
            'url' => env('GEMINI_URL', 'https://generativelanguage.googleapis.com/v1beta/'),
            'models' => ['text' => ['default' => env('GOOGLE_AI_DESIGN_MODEL', 'gemini-3.1-flash-lite')]],
        ],
    ],
];
