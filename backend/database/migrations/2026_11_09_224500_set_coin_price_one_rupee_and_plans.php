<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $offers = [
            ['key' => 'pack_49', 'coins' => 49, 'priceInr' => 49, 'label' => 'Starter', 'badge' => null, 'enabled' => true, 'sort' => 1],
            ['key' => 'pack_99', 'coins' => 99, 'priceInr' => 99, 'label' => 'Plus', 'badge' => null, 'enabled' => true, 'sort' => 2],
            ['key' => 'pack_199', 'coins' => 199, 'priceInr' => 199, 'label' => 'Popular', 'badge' => 'Most bought', 'enabled' => true, 'sort' => 3],
            ['key' => 'pack_299', 'coins' => 299, 'priceInr' => 299, 'label' => 'Standard', 'badge' => null, 'enabled' => true, 'sort' => 4],
            ['key' => 'pack_499', 'coins' => 499, 'priceInr' => 499, 'label' => 'Value', 'badge' => null, 'enabled' => true, 'sort' => 5],
            ['key' => 'pack_999', 'coins' => 999, 'priceInr' => 999, 'label' => 'Mega', 'badge' => null, 'enabled' => true, 'sort' => 6],
            ['key' => 'pack_1999', 'coins' => 1999, 'priceInr' => 1999, 'label' => 'Ultra', 'badge' => 'Best deal', 'enabled' => true, 'sort' => 7],
        ];

        $settings = [
            'coin_price_inr' => '1',
            'coin_pack_coins' => '49',
            'coin_pack_price_inr' => '49',
            'coin_purchase_offers' => json_encode($offers),
        ];

        foreach ($settings as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'created_at' => $now, 'updated_at' => $now]
            );
        }

        Cache::forget('talk_coin_packs_v1');
    }

    public function down(): void
    {
        $now = now();
        $offers = [
            ['key' => 'pack_starter', 'coins' => 100, 'priceInr' => 10, 'label' => 'Starter', 'badge' => null, 'enabled' => true, 'sort' => 1],
            ['key' => 'pack_popular', 'coins' => 500, 'priceInr' => 50, 'label' => 'Popular', 'badge' => 'Most bought', 'enabled' => true, 'sort' => 2],
            ['key' => 'pack_value', 'coins' => 1000, 'priceInr' => 100, 'label' => 'Value', 'badge' => 'Save more', 'enabled' => true, 'sort' => 3],
            ['key' => 'pack_mega', 'coins' => 2500, 'priceInr' => 250, 'label' => 'Mega', 'badge' => 'Best deal', 'enabled' => true, 'sort' => 4],
        ];

        $settings = [
            'coin_price_inr' => '0.1',
            'coin_pack_coins' => '100',
            'coin_pack_price_inr' => '10',
            'coin_purchase_offers' => json_encode($offers),
        ];

        foreach ($settings as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'updated_at' => $now]
            );
        }

        Cache::forget('talk_coin_packs_v1');
    }
};
