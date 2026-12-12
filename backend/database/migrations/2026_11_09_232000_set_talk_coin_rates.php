<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        foreach ([
            'message_coins' => '1',
            'image_message_coins' => '3',
            'audio_coins_per_min' => '10',
            'video_mask_coins_per_min' => '20',
            'video_open_coins_per_min' => '30',
            // Align woman gross ₹ with 1 coin = ₹1
            'woman_earn_chat_inr' => '1',
            'woman_earn_voice_inr' => '10',
            'woman_earn_video_mask_inr' => '20',
            'woman_earn_video_open_inr' => '30',
        ] as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'created_at' => $now, 'updated_at' => $now]
            );
        }

        Cache::forget('app_settings_map');
        Cache::forget('talk_coin_packs_v1');
    }

    public function down(): void
    {
        $now = now();
        foreach ([
            'message_coins' => '10',
            'image_message_coins' => '30',
            'audio_coins_per_min' => '100',
            'video_mask_coins_per_min' => '200',
            'video_open_coins_per_min' => '300',
        ] as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'updated_at' => $now]
            );
        }

        Cache::forget('app_settings_map');
        Cache::forget('talk_coin_packs_v1');
    }
};
