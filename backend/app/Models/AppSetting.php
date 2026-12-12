<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class AppSetting extends Model
{
    protected $primaryKey = 'key';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = ['key', 'value'];

    public static function cameraPreviewVisibility(): int
    {
        return max(0, min(100, (int) self::getFloat('camera_preview_visibility')));
    }

    public static function payoutVideoVerificationEnabled(): bool
    {
        return (bool) self::getValue('payout_video_verification_enabled', true);
    }

    public static function getValue(string $key, mixed $default = null): mixed
    {
        $all = self::cached();

        return array_key_exists($key, $all) ? $all[$key] : $default;
    }

    public static function getFloat(string $key, float $default = 0): float
    {
        return (float) self::getValue($key, $default);
    }

    /** @return array<string, string|null> */
    public static function cached(): array
    {
        return Cache::memo()->remember('app_settings_map', 60, function () {
            return self::query()->pluck('value', 'key')->all();
        });
    }

    public static function putMany(array $pairs): void
    {
        $now = now();
        foreach ($pairs as $key => $value) {
            static::updateOrCreate(
                ['key' => $key],
                ['value' => (string) $value, 'updated_at' => $now]
            );
        }
        Cache::memo()->forget('app_settings_map');
    }
}
