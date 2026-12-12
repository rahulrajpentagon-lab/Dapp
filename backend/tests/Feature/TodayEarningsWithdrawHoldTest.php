<?php

namespace Tests\Feature;

use App\Models\TalkUsage;
use App\Models\User;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TodayEarningsWithdrawHoldTest extends TestCase
{
    use RefreshDatabase;

    public function test_todays_earnings_are_not_withdrawable_until_next_ist_day(): void
    {
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'legal_name' => 'Example Owner',
            'bank_name' => 'Example Bank',
            'account_number' => '123456789',
            'ifsc' => 'EXAM0000123',
        ]);
        $sender = User::factory()->create(['gender' => 'Man']);
        $yesterday = now('Asia/Kolkata')->subDay();

        TalkUsage::create([
            'user_id' => $sender->id,
            'peer_id' => $member->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 50,
            'started_at' => $yesterday,
            'ended_at' => $yesterday,
        ]);
        TalkUsage::create([
            'user_id' => $sender->id,
            'peer_id' => $member->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 100,
            'started_at' => now('Asia/Kolkata'),
            'ended_at' => now('Asia/Kolkata'),
        ]);

        $payload = CoinBilling::earningsPayload($member);
        $heldToday = (float) $payload['heldTodayInr'];
        $this->assertGreaterThan(0, $heldToday);
        $this->assertEqualsWithDelta(
            max(0, round(
                (float) $payload['totalEarningsInr']
                - (float) $payload['transferredInr']
                - (float) $payload['pendingWithdrawInr']
                - $heldToday,
                2
            )),
            (float) $payload['availableInr'],
            0.01
        );
        $this->assertLessThan((float) $payload['totalEarningsInr'], (float) $payload['availableInr']);

        $this->travelTo(now('Asia/Kolkata')->addDay()->startOfDay()->addHour());

        $next = CoinBilling::earningsPayload($member->fresh());
        $this->assertSame(0.0, (float) $next['heldTodayInr']);
        $this->assertEqualsWithDelta(
            (float) $next['totalEarningsInr'],
            (float) $next['availableInr'],
            0.01
        );
    }
}
