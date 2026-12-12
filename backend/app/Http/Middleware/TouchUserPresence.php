<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TouchUserPresence
{
    public function handle(Request $request, Closure $next): Response
    {
        // Never bump presence on logout — that request must mark the user offline.
        if ($request->is('api/auth/logout') || $request->routeIs('logout')) {
            return $next($request);
        }

        $member = $request->user();
        if ($member && $member->status !== 'active') {
            return response()->json(['message' => 'This account is unavailable. Contact Ixoya support.'], 403);
        }
        if ($member && ! $request->is('api/auth/*', 'api/register/*', 'api/profile/me', 'api/support/*')) {
            if (! $member->registration_complete) {
                return response()->json(['message' => 'Complete adult registration to use Ixoya.'], 403);
            }
            if ($member->dob && $member->dob->format('Y-m-d') > today('Asia/Kolkata')->subYearsNoOverflow(18)->format('Y-m-d')) {
                return response()->json(['message' => 'Ixoya is for adults aged 18 or older.'], 403);
            }
        }

        $response = $next($request);

        $user = $request->user();
        if ($user) {
            // After the response so presence writes never delay pay/chat/API payloads.
            $userId = (int) $user->id;
            $lastSeen = $user->last_seen_at;
            app()->terminating(function () use ($userId, $lastSeen) {
                $stale = ! $lastSeen || $lastSeen->lt(now()->subSeconds(45));
                if (! $stale) {
                    return;
                }
                $fresh = \App\Models\User::query()->find($userId);
                if ($fresh?->status === 'active') {
                    $fresh->touchPresence();
                }
            });
        }

        return $response;
    }
}
