<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

class AdminAccount extends Authenticatable
{
    protected $fillable = ['email', 'is_owner'];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return ['password' => 'hashed'];
    }

    public static function passwordRules(): array
    {
        return ['string', 'min:12', 'max:72', function ($attribute, $value, $fail): void {
            if (is_string($value) && strlen($value) > 72) {
                $fail('Use a password of at most 72 bytes.');
            }
        }];
    }

    public static function superAdminEmail(): string
    {
        return strtolower(trim((string) config('app.admin_email')));
    }

    public static function isSuperAdmin(string $email): bool
    {
        return $email !== '' && hash_equals(self::superAdminEmail(), $email);
    }

    public static function forLogin(string $email): ?self
    {
        return self::where('email', $email)
            ->where('is_owner', self::isSuperAdmin($email))
            ->first();
    }

    public static function identity(string $email): array
    {
        $superAdmin = self::isSuperAdmin($email);

        return [
            'email' => $email,
            'name' => $superAdmin ? 'Ixoya Super Admin' : 'Ixoya Admin',
            'isSuperAdmin' => $superAdmin,
        ];
    }
}
