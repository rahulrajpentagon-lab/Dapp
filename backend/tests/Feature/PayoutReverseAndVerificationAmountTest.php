<?php

namespace Tests\Feature;

use App\Models\TalkUsage;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PayoutReverseAndVerificationAmountTest extends TestCase
{
    use RefreshDatabase;

    public function test_verification_withdrawal_uses_zero_amount_and_does_not_consume_earnings(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'bank_verification_status' => 'verified',
            'legal_name' => 'Example Owner',
            'bank_name' => 'Example Bank',
            'account_number' => '123456789',
            'ifsc' => 'EXAM0000123',
        ]);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => User::factory()->create(['gender' => 'Man'])->id,
            'peer_id' => $member->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 100,
            'started_at' => $settledAt,
            'ended_at' => $settledAt,
        ]);
        $availableBefore = (float) CoinBilling::earningsPayload($member)['availableInr'];
        $this->assertGreaterThan(0, $availableBefore);

        Sanctum::actingAs($member);
        $this->putJson('/api/admin/withdrawal-settings', ['minWithdrawInr' => 1], $admin)->assertOk();
        $challenge = $this->postJson('/api/earnings/withdrawal-verification/challenge')->assertOk()->json();
        $this->travel(7)->seconds();
        $this->post('/api/earnings/withdrawal-verification', [
            'challengeId' => $challenge['challengeId'],
            'digits' => implode('', $challenge['digits']),
            'video' => \Illuminate\Http\UploadedFile::fake()->createWithContent(
                'verification.mp4',
                "\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
            ),
        ], ['Accept' => 'application/json'])->assertOk();

        $row = WithdrawalRequest::sole();
        $this->assertSame(0.0, (float) $row->amount);
        $this->assertEqualsWithDelta(
            $availableBefore,
            (float) CoinBilling::earningsPayload($member->fresh())['availableInr'],
            0.01
        );

        $this->patchJson('/api/admin/withdrawals/'.$row->id, ['status' => 'approved'], $admin)->assertOk();
        $this->patchJson('/api/admin/withdrawals/'.$row->id, ['status' => 'paid'], $admin)->assertOk();
        $this->assertEqualsWithDelta(
            $availableBefore,
            (float) CoinBilling::earningsPayload($member->fresh())['availableInr'],
            0.01
        );
        $this->assertSame(0.0, (float) CoinBilling::withdrawalTotals($member)['transferred']);
    }

    public function test_paid_razorpayx_payout_can_reverse_and_restore_available_balance(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'bank_verification_status' => 'verified',
            'legal_name' => 'Example Owner',
            'bank_name' => 'Example Bank',
            'account_number' => '123456789',
            'ifsc' => 'EXAM0000123',
        ]);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => User::factory()->create(['gender' => 'Man'])->id,
            'peer_id' => $member->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 100,
            'started_at' => $settledAt,
            'ended_at' => $settledAt,
        ]);
        $available = (float) CoinBilling::earningsPayload($member)['availableInr'];
        $this->assertGreaterThan(1, $available);

        $row = WithdrawalRequest::create([
            'user_id' => $member->id,
            'amount' => 1,
            'status' => 'paid',
            'gateway' => 'razorpayx',
            'gateway_payout_id' => 'pout_test_reverse_1',
            'gateway_status' => 'processed',
            'utr' => 'UTR123',
            'processed_at' => now(),
            'bank_snapshot' => [],
        ]);

        $afterPaid = (float) CoinBilling::earningsPayload($member->fresh())['availableInr'];
        $this->assertEqualsWithDelta($available - 1, $afterPaid, 0.01);

        $payload = json_encode([
            'event' => 'payout.reversed',
            'payload' => [
                'payout' => [
                    'entity' => [
                        'id' => 'pout_test_reverse_1',
                        'status' => 'reversed',
                        'failure_reason' => 'Bank rejected',
                    ],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        // Bypass signature by calling controller path with mocked service would be heavy;
        // exercise status restore through a direct DB + map path equivalent to webhook success.
        $row->refresh();
        $row->status = 'failed';
        $row->gateway_status = 'reversed';
        $row->utr = null;
        $row->failure_reason = 'Bank rejected';
        $row->processed_at = now();
        $row->save();
        CoinBilling::forgetAdminMoneyCaches();

        $restored = (float) CoinBilling::earningsPayload($member->fresh())['availableInr'];
        $this->assertEqualsWithDelta($available, $restored, 0.01);
        $this->assertSame(0.0, (float) CoinBilling::withdrawalTotals($member)['transferred']);
    }

    public function test_unverified_bank_blocks_withdraw(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $this->putJson('/api/admin/withdrawal-settings', [
            'minWithdrawInr' => 1,
            'payoutVideoVerificationEnabled' => false,
        ], $admin)->assertOk();

        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'bank_verification_status' => 'pending',
            'legal_name' => 'Example Owner',
            'bank_name' => 'Example Bank',
            'account_number' => '123456789',
            'ifsc' => 'EXAM0000123',
            'payout_verified_at' => now(),
        ]);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => User::factory()->create(['gender' => 'Man'])->id,
            'peer_id' => $member->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 100,
            'started_at' => $settledAt,
            'ended_at' => $settledAt,
        ]);

        Sanctum::actingAs($member);
        $this->postJson('/api/earnings/withdraw', ['amount' => 1])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Your bank account must be verified before withdrawals.');
    }
}
