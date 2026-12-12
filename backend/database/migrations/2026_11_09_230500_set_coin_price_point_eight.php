<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $rpc = 0.8;
        $tiers = [
            ['key' => 'pack_49', 'coins' => 49, 'label' => 'Starter', 'badge' => null, 'sort' => 1],
            ['key' => 'pack_99', 'coins' => 99, 'label' => 'Plus', 'badge' => null, 'sort' => 2],
            ['key' => 'pack_199', 'coins' => 199, 'label' => 'Popular', 'badge' => 'Popular', 'sort' => 3],
            ['key' => 'pack_299', 'coins' => 299, 'label' => 'Standard', 'badge' => null, 'sort' => 4],
            ['key' => 'pack_499', 'coins' => 499, 'label' => 'Value', 'badge' => null, 'sort' => 5],
            ['key' => 'pack_999', 'coins' => 999, 'label' => 'Mega', 'badge' => null, 'sort' => 6],
            ['key' => 'pack_1999', 'coins' => 1999, 'label' => 'Ultra', 'badge' => 'Best', 'sort' => 7],
        ];

        $offers = [];
        foreach ($tiers as $t) {
            $coins = (float) $t['coins'];
            $offers[] = [
                'key' => $t['key'],
                'coins' => $coins,
                'priceInr' => round($coins * $rpc, 2),
                'label' => $t['label'],
                'badge' => $t['badge'],
                'enabled' => true,
                'sort' => $t['sort'],
            ];
        }

        $settings = [
            'coin_price_inr' => '0.8',
            'coin_pack_coins' => '49',
            'coin_pack_price_inr' => (string) round(49 * $rpc, 2),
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
        $rpc = 1.0;
        $tiers = [
            ['key' => 'pack_49', 'coins' => 49, 'label' => 'Starter', 'badge' => null, 'sort' => 1],
            ['key' => 'pack_99', 'coins' => 99, 'label' => 'Plus', 'badge' => null, 'sort' => 2],
            ['key' => 'pack_199', 'coins' => 199, 'label' => 'Popular', 'badge' => 'Popular', 'sort' => 3],
            ['key' => 'pack_299', 'coins' => 299, 'label' => 'Standard', 'badge' => null, 'sort' => 4],
            ['key' => 'pack_499', 'coins' => 499, 'label' => 'Value', 'badge' => null, 'sort' => 5],
            ['key' => 'pack_999', 'coins' => 999, 'label' => 'Mega', 'badge' => null, 'sort' => 6],
            ['key' => 'pack_1999', 'coins' => 1999, 'label' => 'Ultra', 'badge' => 'Best', 'sort' => 7],
        ];

        $offers = [];
        foreach ($tiers as $t) {
            $coins = (float) $t['coins'];
            $offers[] = [
                'key' => $t['key'],
                'coins' => $coins,
                'priceInr' => round($coins * $rpc, 2),
                'label' => $t['label'],
                'badge' => $t['badge'],
                'enabled' => true,
                'sort' => $t['sort'],
            ];
        }

        foreach ([
            'coin_price_inr' => '1',
            'coin_pack_coins' => '49',
            'coin_pack_price_inr' => '49',
            'coin_purchase_offers' => json_encode($offers),
        ] as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'updated_at' => $now]
            );
        }

        Cache::forget('talk_coin_packs_v1');
    }
};
