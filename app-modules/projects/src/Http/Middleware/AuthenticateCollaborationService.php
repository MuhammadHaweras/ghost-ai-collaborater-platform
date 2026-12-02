<?php

namespace Modules\Projects\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateCollaborationService
{
    public function handle(Request $request, Closure $next): Response
    {
        $secret = config('collaboration.snapshot_secret');
        abort_unless(is_string($secret) && strlen($secret) >= 32, 503);
        abort_unless(hash_equals($secret, $request->bearerToken() ?? ''), 401);

        return $next($request);
    }
}
