<?php

namespace App\Http\Middleware;

use App\Support\AdminSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminKey
{
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('app.admin_key', env('ADMIN_API_KEY', 'ixoya-local-admin'));

        // A local development shortcut must never authorize a deployed request.
        if ($expected === '' && app()->isLocal()) {
            return $next($request);
        }

        $provided = (string) (
            $request->header('X-Admin-Key')
            ?: (app()->isLocal() ? $request->query('admin_key', '') : '')
        );

        $email = AdminSession::actor((string) $request->header('X-Admin-Key'));
        if ($email !== null) {
            $request->attributes->set('admin_email', $email);

            return $next($request);
        }

        if ($expected === '' || ($expected === 'ixoya-local-admin' && ! app()->isLocal())
            || ! hash_equals($expected, $provided)) {
            return response()->json(['message' => 'Admin key required.'], 401);
        }

        return $next($request);
    }
}
