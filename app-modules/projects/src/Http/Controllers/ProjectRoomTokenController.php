<?php

namespace Modules\Projects\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Projects\Models\Project;

class ProjectRoomTokenController
{
    public function __invoke(Request $request, Project $project): JsonResponse
    {
        $secret = config('collaboration.secret');
        $url = config('collaboration.url');
        abort_unless(is_string($secret) && strlen($secret) >= 32 && is_string($url)
            && in_array(parse_url($url, PHP_URL_SCHEME), ['ws', 'wss'], true) && parse_url($url, PHP_URL_HOST), 503);

        $document = 'project:'.$project->getKey();
        $payload = $this->base64UrlEncode(json_encode([
            'sub' => (string) $request->user()->getAuthIdentifier(),
            'doc' => $document,
            'exp' => now()->addMinutes(2)->getTimestamp(),
        ], JSON_THROW_ON_ERROR));
        $signature = $this->base64UrlEncode(hash_hmac('sha256', $payload, $secret, binary: true));

        return response()->json([
            'document' => $document,
            'token' => $payload.'.'.$signature,
            'url' => $url,
        ], headers: ['Cache-Control' => 'private, no-store']);
    }

    private function base64UrlEncode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }
}
