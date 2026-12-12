<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

final class ChildSafetySession
{
    public static function issue(string $email): string
    {
        $token = Str::random(64);
        Cache::put(self::key($token), $email, now()->addHours(4));

        return $token;
    }

    public static function actor(string $token): ?string
    {
        if (! preg_match('/^[A-Za-z0-9]{64}$/D', $token)) {
            return null;
        }

        $email = Cache::get(self::key($token));

        $configured = strtolower(trim((string) config('app.admin_email')));

        return is_string($email) && hash_equals($configured, $email) ? $email : null;
    }

    public static function revoke(string $token): void
    {
        Cache::forget(self::key($token));
    }

    private static function key(string $token): string
    {
        return 'child_safety_session:'.hash('sha256', $token);
    }
}
