<?php

namespace App\Support;

final class LocalLoginCode
{
    public static function forEmail(string $email, string $purpose): ?string
    {
        if (! app()->environment('local') || (int) strtotime((string) config('app.local_login_codes_until')) <= time()) {
            return null;
        }

        foreach (explode(',', (string) config('app.local_login_codes.'.$purpose)) as $entry) {
            [$address, $code] = array_pad(explode(':', trim($entry), 2), 2, '');
            if (strtolower(trim($address)) === $email && preg_match('/^[0-9]{4}$/D', $code)) {
                return $code;
            }
        }

        return null;
    }
}
