<?php

namespace Tests\Feature;

use App\Models\TalkUsage;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ManualFemalePayoutTest extends TestCase
{
    use RefreshDatabase;

    public function test_withdrawal_video_requires_bank_details_balance_and_a_fresh_challenge(): void
    {
        Storage::fake('local', ['serve' => true]);
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $member = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'verified' => false, 'bank_verification_status' => 'verified',
            'legal_name' => 'Example Owner', 'bank_name' => 'Example Bank',
            'account_number' => '123456789', 'ifsc' => null,
        ]);
        $sender = User::factory()->create(['gender' => 'Man']);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => $sender->id, 'peer_id' => $member->id, 'kind' => 'chat',
            'status' => 'ended', 'messages_sent' => 100, 'started_at' => $settledAt, 'ended_at' => $settledAt,
        ]);
        Sanctum::actingAs($member);
        $endpoint = '/api/earnings/withdrawal-verification';

        $this->postJson($endpoint.'/challenge')->assertUnprocessable();
        $member->update(['ifsc' => 'EXAM0000123']);
        $this->putJson('/api/admin/withdrawal-settings', ['minWithdrawInr' => 1000000], $admin)
            ->assertOk()->assertJsonPath('minWithdrawInr', 1000000);
        $this->postJson($endpoint.'/challenge')->assertUnprocessable();
        $this->putJson('/api/admin/withdrawal-settings', ['minWithdrawInr' => 1], $admin)->assertOk();

        $previous = $this->postJson($endpoint.'/challenge')->assertOk()
            ->assertJsonPath('cameraPreviewVisibility', 0)->json();
        $this->putJson('/api/admin/withdrawal-settings', ['minWithdrawInr' => 1, 'cameraPreviewVisibility' => 101], $admin)
            ->assertUnprocessable();
        $this->putJson('/api/admin/withdrawal-settings', ['minWithdrawInr' => 1, 'cameraPreviewVisibility' => 50], $admin)
            ->assertOk()->assertJsonPath('cameraPreviewVisibility', 50);
        $challenge = $this->postJson($endpoint.'/challenge')->assertOk()
            ->assertJsonPath('cameraPreviewVisibility', 50)->assertJsonCount(3, 'digits')->json();
        $this->assertNotSame($previous['digits'], $challenge['digits']);
        $originalVideo = "\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom";
        $upload = fn (array $attempt) => $this->post($endpoint, [
            'challengeId' => $attempt['challengeId'],
            'digits' => implode('', $attempt['digits']),
            'video' => UploadedFile::fake()->createWithContent('verification.mp4', $originalVideo),
        ], ['Accept' => 'application/json']);
        $upload($challenge)->assertUnprocessable();
        $this->travel(7)->seconds();
        $upload($previous)->assertUnprocessable();
        $upload($challenge)->assertOk()->assertJsonPath('withdrawal.status', 'pending')
            ->assertJsonPath('message', 'Verification in progress');
        $upload($challenge)->assertOk();

        $row = WithdrawalRequest::sole();
        $this->assertSame($originalVideo, Storage::disk('local')->get($row->verification_video_path));
        $this->getJson('/api/earnings')->assertOk()->assertJsonPath('payoutPending', false)
            ->assertJsonPath('payoutVerificationPending', true)->assertJsonPath('payoutVerified', false)
            ->assertJsonMissingPath('withdrawals.0.verification');
        $review = $this->getJson('/api/admin/withdrawals', $admin)->assertOk()
            ->assertJsonPath('withdrawals.0.verification.digits', $challenge['digits'])
            ->json('withdrawals.0.verification.url');
        $memberEndpoint = '/api/admin/users/'.$member->id;
        $this->getJson('/api/admin/users?wallet=0', $admin)->assertOk()
            ->assertJsonPath('users.1.payoutVerification', ['hasVideo' => true, 'status' => 'pending'])
            ->assertJsonPath('users.0.payoutVerification', null);
        $this->getJson($memberEndpoint, $admin)->assertOk()
            ->assertJsonPath('user.payoutVerification.status', 'pending');
        $this->get('/api/admin/withdrawals/'.$row->id.'/verification-video')->assertForbidden();
        $this->get($review)->assertOk()->assertHeader('Cache-Control', 'no-store, private');

        $this->patchJson('/api/admin/withdrawals/'.$row->id, ['status' => 'approved'], $admin)->assertOk();
        $this->getJson($memberEndpoint, $admin)->assertOk()
            ->assertJsonPath('user.payoutVerification.status', 'verified');
        Sanctum::actingAs($member->fresh());
        $this->getJson('/api/earnings')->assertOk()
            ->assertJsonPath('payoutVerificationPending', false)->assertJsonPath('payoutVerified', true);
        $this->travel(16)->minutes();
        $this->get($review)->assertForbidden();

        $this->patchJson('/api/admin/withdrawals/'.$row->id, ['status' => 'paid'], $admin)->assertOk();
        $extra = TalkUsage::firstOrFail()->replicate();
        $extra->started_at = $settledAt;
        $extra->ended_at = $settledAt;
        $extra->save();
        $this->postJson($endpoint.'/challenge')->assertConflict();
        $nextWithdrawal = $this->postJson('/api/earnings/withdraw', ['amount' => 1])
            ->assertOk()->json('withdrawal.id');
        $this->postJson('/api/earnings/withdrawals/'.$nextWithdrawal.'/cancel')->assertOk();

        $member->update(['verified' => true]);
        $reviewEndpoint = '/api/admin/users/'.$member->id;
        $this->postJson($reviewEndpoint.'/payout-reverification', [], $admin)->assertOk()
            ->assertJsonPath('verified', false)->assertJsonPath('reverificationRequired', true)
            ->assertJsonPath('withdrawal.status', 'paid');
        Sanctum::actingAs($member->fresh());
        $this->postJson('/api/earnings/withdraw', ['amount' => 1])->assertUnprocessable();

        $retry = $this->postJson($endpoint.'/challenge')->assertOk()->json();
        $this->travel(7)->seconds();
        $newWithdrawal = $upload($retry)->assertOk()->json('withdrawal.id');
        $this->getJson($reviewEndpoint.'/payout-verification', $admin)->assertOk()
            ->assertJsonPath('withdrawal.status', 'pending')->assertJsonPath('withdrawal.verification.digits', $retry['digits']);
        $this->patchJson('/api/admin/withdrawals/'.$newWithdrawal, ['status' => 'rejected'], $admin)->assertOk();
        $this->patchJson('/api/admin/withdrawals/'.$newWithdrawal, ['status' => 'approved'], $admin)->assertUnprocessable();
        $finalAttempt = $this->postJson($endpoint.'/challenge')->assertOk()->json();
        $this->travel(7)->seconds();
        $finalWithdrawal = $upload($finalAttempt)->assertOk()->json('withdrawal.id');
        $this->patchJson('/api/admin/withdrawals/'.$finalWithdrawal, ['status' => 'approved'], $admin)->assertOk();
        $this->getJson($reviewEndpoint.'/payout-verification', $admin)->assertOk()
            ->assertJsonPath('verified', true)->assertJsonPath('reverificationRequired', false);

        $this->patchJson('/api/admin/withdrawals/'.$finalWithdrawal, ['status' => 'rejected'], $admin)->assertOk();
        $this->getJson($reviewEndpoint.'/payout-verification', $admin)->assertOk()
            ->assertJsonPath('verified', false)->assertJsonPath('reverificationRequired', true);
        Sanctum::actingAs($member->fresh());
        $this->getJson('/api/earnings')->assertOk()
            ->assertJsonPath('payoutVerified', false)
            ->assertJsonPath('payoutReverificationRequired', true)
            ->assertJsonPath('payoutPending', false);
        $this->postJson('/api/earnings/withdraw', ['amount' => 1])->assertUnprocessable();
        $this->postJson($endpoint.'/challenge')->assertOk();

        $this->patchJson('/api/admin/withdrawals/'.$row->id, ['status' => 'rejected'], $admin)->assertUnprocessable();
    }

    public function test_admin_can_disable_and_restore_the_withdrawal_video_requirement(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $settings = '/api/admin/withdrawal-settings';
        $withdraw = '/api/earnings/withdraw';
        $challenge = '/api/earnings/withdrawal-verification/challenge';
        $member = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'verified' => false, 'payout_reverification_required' => true,
            'bank_verification_status' => 'unverified',
            'legal_name' => 'Example Owner', 'bank_name' => 'Example Bank',
            'account_number' => '123456789', 'ifsc' => null,
        ]);
        Sanctum::actingAs($member);

        $this->getJson($settings, $admin)->assertOk()->assertJsonPath('payoutVideoVerificationEnabled', true);
        $disabled = ['minWithdrawInr' => 1, 'payoutVideoVerificationEnabled' => false];
        $this->putJson($settings, $disabled)->assertUnauthorized();
        $this->putJson($settings, $disabled, $admin)->assertOk()->assertJsonPath('payoutVideoVerificationEnabled', false);
        $this->postJson($withdraw, ['amount' => 1])->assertUnprocessable()
            ->assertJsonPath('message', 'Add your bank details before requesting a withdrawal.');
        $member->update(['ifsc' => 'EXAM0000123']);
        $this->postJson($withdraw, ['amount' => 1])->assertUnprocessable()
            ->assertJsonPath('message', 'Your bank account must be verified before withdrawals.');
        $member->update(['bank_verification_status' => 'verified']);
        Sanctum::actingAs($member->fresh());
        $this->postJson($withdraw, ['amount' => 1])->assertUnprocessable()
            ->assertJsonPath('message', 'Your available earnings are below the withdrawal minimum.');

        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => User::factory()->create(['gender' => 'Man'])->id, 'peer_id' => $member->id,
            'kind' => 'chat', 'status' => 'ended', 'messages_sent' => 100,
            'started_at' => $settledAt, 'ended_at' => $settledAt,
        ]);
        $today = $this->getJson('/api/earnings')->assertOk()->json('earnings.todayEarningsInr');
        $this->getJson('/api/earnings?summary=1')->assertOk()
            ->assertExactJson(['earnings' => ['todayEarningsInr' => $today]]);
        $this->getJson('/api/earnings')->assertOk()
            ->assertJsonPath('payoutVideoVerificationEnabled', false)
            ->assertJsonPath('payoutVerified', false)
            ->assertJsonPath('payoutReverificationRequired', true);
        $this->postJson($challenge)->assertConflict();
        $this->postJson($withdraw, ['amount' => 1000000])->assertUnprocessable()
            ->assertJsonPath('message', 'Amount exceeds the available balance.');
        $this->postJson($withdraw, ['amount' => 1])->assertOk()->assertJsonPath('withdrawal.status', 'pending');

        $row = WithdrawalRequest::where('user_id', $member->id)->sole();
        $this->assertNull($row->verification_video_path);
        $this->assertNull($member->fresh()->payout_verified_at);
        $this->postJson($withdraw, ['amount' => 1])->assertConflict();
        $this->postJson('/api/earnings/withdrawals/'.$row->id.'/cancel')->assertOk();
        $this->putJson($settings, array_replace($disabled, ['payoutVideoVerificationEnabled' => true]), $admin)
            ->assertOk()->assertJsonPath('payoutVideoVerificationEnabled', true);
        $this->postJson($withdraw, ['amount' => 1])->assertUnprocessable()
            ->assertJsonPath('message', 'Record your payout verification video first.');
        $this->postJson($challenge)->assertOk();
    }

    public function test_recording_an_external_transfer_updates_paid_and_available_balances(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $headers = ['X-Admin-Key' => 'test-admin-key'];
        $member = User::factory()->create(['gender' => 'Woman', 'account_number' => null, 'ifsc' => null]);
        $sender = User::factory()->create(['gender' => 'Man']);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => $sender->id, 'peer_id' => $member->id, 'kind' => 'chat',
            'status' => 'ended', 'messages_sent' => 100,
            'started_at' => $settledAt, 'ended_at' => $settledAt,
        ]);
        $available = CoinBilling::earningsPayload($member, true)['availableInr'];
        $this->assertGreaterThan(2, $available);
        $list = '/api/admin/female-earnings?search='.$member->id;
        $payout = '/api/admin/female-earnings/'.$member->id.'/manual-payout';
        $record = ['amount' => '1.00', 'transferId' => 'TEST-TRANSFER-001', 'confirmed' => true];

        $this->postJson($payout, $record, $headers)->assertCreated()->assertJsonPath('payout.status', 'paid');
        $this->postJson($payout, $record, $headers)->assertUnprocessable();
        $this->getJson($list, $headers)->assertOk()
            ->assertJsonPath('users.0.payoutStatus', 'Partially paid')
            ->assertJsonPath('users.0.previouslyPaidInr', 1)
            ->assertJsonPath('users.0.availableBalanceInr', fn ($value) => (float) $value === round($available - 1, 2));

        $record['amount'] = number_format($available - 1, 2, '.', '');
        $record['transferId'] = 'TEST-TRANSFER-002';
        $this->postJson($payout, $record, $headers)->assertCreated();
        $this->getJson($list, $headers)->assertOk()
            ->assertJsonPath('users.0.payoutStatus', 'Paid')
            ->assertJsonPath('users.0.availableBalanceInr', 0);
    }
}
