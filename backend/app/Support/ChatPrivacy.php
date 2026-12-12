<?php

namespace App\Support;

use App\Models\AppSetting;

class ChatPrivacy
{
    /** Seconds until text messages auto-delete (default 5 hours). */
    public static function textTtlSeconds(): int
    {
        return max(60, (int) AppSetting::getFloat('chat_text_ttl_seconds', 5 * 60 * 60));
    }

    /** Seconds after receiver first opens an image before delete (default 30). */
    public static function imageViewTtlSeconds(): int
    {
        return max(5, (int) AppSetting::getFloat('chat_image_view_ttl_seconds', 30));
    }

    /** Max voice playthroughs before delete (default 1). */
    public static function voicePlaybackLimit(): int
    {
        return max(1, (int) AppSetting::getFloat('chat_voice_playback_limit', 1));
    }

    /** Max voice note recording length in seconds (default 10). */
    public static function voiceMaxSeconds(): int
    {
        return max(3, min(120, (int) AppSetting::getFloat('chat_voice_max_seconds', 10)));
    }

    /** Seconds the privacy banner stays visible in chat (default 8). */
    public static function privacyBannerSeconds(): int
    {
        return max(3, (int) AppSetting::getFloat('chat_privacy_banner_seconds', 8));
    }

    /** @return array<string, int> */
    public static function settings(): array
    {
        return [
            'textTtlSeconds' => self::textTtlSeconds(),
            'imageViewTtlSeconds' => self::imageViewTtlSeconds(),
            'voicePlaybackLimit' => self::voicePlaybackLimit(),
            'voiceMaxSeconds' => self::voiceMaxSeconds(),
            'privacyBannerSeconds' => self::privacyBannerSeconds(),
        ];
    }
}
