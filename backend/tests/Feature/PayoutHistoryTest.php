<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\WithdrawalRequest;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PayoutHistoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_history_loads_ten_recent_payouts_then_more_on_cursor(): void
    {
        $this->freezeSecond();
        $user = User::factory()->create(['gender' => 'Woman', 'status' => 'active', 'registration_complete' => true]);
        $other = User::factory()->create(['gender' => 'Woman']);
        $this->withdrawal($other, 'paid', now()->subSecond());

        $ids = [];
        for ($i = 0; $i < 12; $i++) {
            $ids[] = $this->withdrawal($user, 'paid', now()->subSeconds($i))->id;
        }

        Sanctum::actingAs($user);
        $url = '/api/earnings/withdrawals?status=paid';

        $initial = $this->getJson($url)->assertOk()->assertJsonCount(10, 'withdrawals')
            ->assertJsonPath('withdrawals.*.id', array_slice($ids, 0, 10));
        $this->assertNotNull($initial->json('nextCursor'));

        $this->getJson($url.'&cursor='.$initial->json('nextCursor'))->assertOk()
            ->assertJsonPath('withdrawals.*.id', array_slice($ids, 10))
            ->assertJsonPath('nextCursor', null);
    }

    private function withdrawal(User $user, string $status, $createdAt): WithdrawalRequest
    {
        $row = new WithdrawalRequest(['user_id' => $user->id, 'status' => $status, 'amount' => 100]);
        $row->created_at = $createdAt;
        $row->save();

        return $row;
    }
}
