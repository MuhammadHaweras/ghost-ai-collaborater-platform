<?php

$s3Endpoint = env('AWS_ENDPOINT');
$neonStorage = [
    'key' => env('GHOST_AI_AWS_ACCESS_KEY_ID'),
    'secret' => env('GHOST_AI_AWS_SECRET_ACCESS_KEY'),
    'region' => env('GHOST_AI_AWS_REGION'),
    'endpoint' => env('GHOST_AI_AWS_ENDPOINT_URL_S3'),
];

// An explicit S3 endpoint wins. Otherwise, use the Neon integration only as a complete set.
$useNeonStorage = ($s3Endpoint === null || $s3Endpoint === '')
    && count(array_filter($neonStorage, fn ($value) => is_string($value) && trim($value) !== '')) === count($neonStorage);

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'local'),

    'spec_disk' => env('PROJECT_SPEC_DISK', env('COLLABORATION_SNAPSHOT_DISK', 's3')),

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => true,
            'throw' => false,
            'report' => false,
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => rtrim(env('APP_URL', 'http://localhost'), '/').'/storage',
            'visibility' => 'public',
            'throw' => false,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            'key' => $useNeonStorage ? $neonStorage['key'] : env('AWS_ACCESS_KEY_ID'),
            'secret' => $useNeonStorage ? $neonStorage['secret'] : env('AWS_SECRET_ACCESS_KEY'),
            'region' => $useNeonStorage ? $neonStorage['region'] : env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => $useNeonStorage ? null : env('AWS_URL'),
            'endpoint' => $useNeonStorage ? $neonStorage['endpoint'] : $s3Endpoint,
            'use_path_style_endpoint' => $useNeonStorage ? true : env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => true,
            'report' => false,
            'http' => ['connect_timeout' => 3, 'timeout' => 8],
            'retries' => 0,
            'request_checksum_calculation' => 'when_required',
            'response_checksum_validation' => 'when_required',
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
