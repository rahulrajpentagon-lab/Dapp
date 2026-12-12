<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\WithdrawalRequest;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminWithdrawalTableTest extends TestCase
{
    use RefreshDatabase;

    public function test_paginated_withdrawals_use_database_filters_sorting_and_global_totals(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $member = User::factory()->create(['name' => 'Table Test Member']);
        foreach (range(1, 12) as $amount) {
            WithdrawalRequest::create(['user_id' => $member->id, 'status' => 'pending', 'amount' => $amount]);
        }
        WithdrawalRequest::create(['user_id' => $member->id, 'status' => 'paid', 'amount' => 100]);

        $this->getJson('/api/admin/withdrawals?perPage=10')->assertUnauthorized();
        $headers = ['X-Admin-Key' => 'test-admin-key'];
        $this->getJson('/api/admin/withdrawals?perPage=10&status=pending&search=Table&sort=amount&direction=asc&page=2', $headers)
            ->assertOk()
            ->assertJsonPath('total', 12)
            ->assertJsonPath('lastPage', 2)
            ->assertJsonCount(2, 'withdrawals')
            ->assertJsonPath('withdrawals.0.amount', 11)
            ->assertJsonPath('statusTotals.paid.count', 1);
        $this->getJson('/api/admin/withdrawals?perPage=10&from=2099-12-01', $headers)
            ->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/admin/withdrawals?perPage=250', $headers)->assertUnprocessable();
        $this->getJson('/api/admin/withdrawals?status=all', $headers)->assertOk()->assertJsonCount(13, 'withdrawals');
    }
}
