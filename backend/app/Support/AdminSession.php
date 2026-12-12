<?php

namespace App\Support;

use App\Models\AdminAccount;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

final class AdminSession
{
    public static function issue(AdminAccount $account): string
    {
        $token = 'ixoya_admin_'.Str::random(64);
        Cache::put(self::key($token), [
            'email' => $account->email,
            'password' => hash('sha256', $account->password),
        ], now()->addHours(12));

        return $token;
    }

    public static function actor(string $token): ?string
    {
        if (! preg_match('/^ixoya_admin_[A-Za-z0-9]{64}$/D', $token)) {
            return null;
        }

        $session = Cache::get(self::key($token));
        if (! is_array($session)) {
            return null;
        }

        $account = AdminAccount::forLogin($session['email']);

        return $account?->password && hash_equals($session['password'], hash('sha256', $account->password))
            ? $account->email
            : null;
    }

    public static function revoke(string $token): void
    {
        Cache::forget(self::key($token));
    }

    private static function key(string $token): string
    {
        return 'admin_session:'.hash('sha256', $token);
    }
}
