<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminStatsWalletTest extends TestCase
{
    use RefreshDatabase;

    public function test_wallet_totals_are_available_on_a_cold_light_request_and_refresh_to_zero(): void
    {
        config(['app.admin_key' => 'admin-stats-test']);
        $headers = ['X-Admin-Key' => 'admin-stats-test'];
        $member = User::factory()->create(['coins' => 41.25]);
        $value = round(41.25 * CoinBilling::rates()['rupeesPerCoin'], 2);

        $this->getJson('/api/admin/stats?light=1', $headers)->assertOk()
            ->assertJsonPath('totalCoins', 41.25)->assertJsonPath('walletBalanceInr', $value);
        $this->getJson('/api/admin/stats', $headers)->assertOk()->assertJsonPath('totalCoins', 41.25);

        $member->update(['coins' => 0]);
        $this->travel(21)->seconds();
        $this->getJson('/api/admin/stats?light=1', $headers)->assertOk()->assertJsonPath('totalCoins', 0);
        $this->getJson('/api/admin/stats', $headers)->assertOk()->assertJsonPath('walletBalanceInr', 0);
    }
}
