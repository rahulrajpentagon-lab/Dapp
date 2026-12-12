<?php

namespace Tests\Feature;

use App\Models\AdminAccount;
use App\Models\AppSetting;
use App\Models\CallSession;
use App\Models\CoinTransaction;
use App\Models\TalkPayment;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdminBusinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_deployed_admin_access_rejects_empty_default_and_url_keys(): void
    {
        $this->app->instance('env', 'production');
        config(['app.admin_key' => '']);
        $this->getJson('/api/admin/business')->assertUnauthorized();
        config(['app.admin_key' => 'ixoya-local-admin']);
        $this->getJson('/api/admin/business', ['X-Admin-Key' => 'ixoya-local-admin'])->assertUnauthorized();
        config(['app.admin_key' => 'test-admin-key']);
        $this->getJson('/api/admin/business?admin_key=test-admin-key')->assertUnauthorized();
        $this->getJson('/api/admin/business', ['X-Admin-Key' => 'test-admin-key'])->assertOk();
    }

    public function test_dashboard_separates_confirmed_collections_payouts_and_recorded_expenses(): void
    {
        $this->freezeTime();
        $owner = 'owner@example.test';
        config(['app.admin_email' => $owner, 'app.admin_key' => 'test-admin-key']);
        AdminAccount::create(['email' => $owner, 'is_owner' => true])
            ->forceFill(['password' => 'test-admin-password'])->save();
        $admin = ['X-Admin-Key' => $this->postJson('/api/admin/login', [
            'email' => $owner, 'password' => 'test-admin-password',
        ])->assertOk()->json('token')];
        $user = User::factory()->create(['coins' => 150]);
        foreach ([
            [100, 'paid', false, 'INR'], [200, 'paid', true, 'INR'], [400, 'failed', false, 'INR'],
            [800, 'paid', false, 'USD'],
        ] as [$amount, $status, $demo, $currency]) {
            TalkPayment::create([
                'user_id' => $user->id, 'plan_key' => 'example', 'amount' => $amount,
                'status' => $status, 'demo' => $demo, 'currency' => $currency,
            ]);
        }
        WithdrawalRequest::create(['user_id' => $user->id, 'amount' => 25, 'status' => 'paid']);
        $expense = [
            'request_id' => (string) \Illuminate\Support\Str::uuid(), 'incurred_on' => now('Asia/Kolkata')->toDateString(),
            'category' => 'Hosting', 'description' => 'Hosting invoice', 'amount_inr' => '5.50', 'repeats_monthly' => true,
        ];
        $this->getJson('/api/admin/business')->assertUnauthorized();
        $this->postJson('/api/admin/business/expenses', $expense, ['X-Admin-Key' => 'test-admin-key'])->assertForbidden();
        $id = $this->postJson('/api/admin/business/expenses', $expense, $admin)->assertCreated()->json('id');
        $this->postJson('/api/admin/business/expenses', $expense, $admin)->assertOk();
        $this->postJson('/api/admin/business/expenses', array_replace($expense, ['amount_inr' => '9.00']), $admin)
            ->assertConflict();
        $this->getJson('/api/admin/business', $admin)->assertOk()
            ->assertJsonPath('payments.today.inr', 100)
            ->assertJsonPath('payments.yesterday.inr', 0)
            ->assertJsonPath('payments.lifetime.count', 1)
            ->assertJsonPath('walletCoins', 150)
            ->assertJsonPath('payouts.paid.inr', 25)
            ->assertJsonPath('expenses.inr', 5.5)
            ->assertJsonPath('expenses.records.total', 1)
            ->assertJsonPath('expenses.recurring.0.series_id', $expense['request_id']);

        Storage::fake('local');
        $receipt = '/api/admin/business/expenses/'.$id.'/receipt';
        $headers = $admin + ['Accept' => 'application/json'];
        $this->post($receipt, ['receipt' => UploadedFile::fake()->image('receipt.png')], $headers)->assertNoContent();
        $this->get($receipt, ['X-Admin-Key' => 'test-admin-key'])->assertForbidden();
        $this->get($receipt, $headers)->assertOk()->assertDownload('ixoya-expense-'.$id.'.png');
        $this->getJson('/api/admin/business', $admin)->assertOk()->assertJsonPath('expenses.records.data.0.has_receipt', 1);
    }

    public function test_unverified_users_cannot_be_paid_through_razorpay_when_verification_is_required(): void
    {
        config([
            'app.admin_key' => 'test-admin-key', 'services.razorpayx.enabled' => true,
            'services.razorpayx.account_number' => 'test', 'services.razorpayx.key_id' => 'test',
            'services.razorpayx.key_secret' => 'test', 'services.razorpayx.webhook_secret' => 'test-secret',
        ]);
        Http::fake();
        $member = User::factory()->create(['gender' => 'Woman', 'verified' => false]);
        $this->postJson('/api/admin/female-earnings/'.$member->id.'/payout', ['amount' => 5], ['X-Admin-Key' => 'test-admin-key'])
            ->assertUnprocessable()->assertJsonPath('message', 'Complete the required payout verification before sending funds.');
        $this->assertDatabaseCount('withdrawal_requests', 0);
        Http::assertNothingSent();
    }

    public function test_razorpay_webhook_does_not_mark_a_manual_record_paid_using_a_reference_match(): void
    {
        config(['services.razorpayx.webhook_secret' => 'test-secret']);
        $member = User::factory()->create(['gender' => 'Woman']);
        $manual = WithdrawalRequest::create([
            'user_id' => $member->id, 'amount' => 100, 'status' => 'pending', 'gateway_reference_id' => 'manual-ref',
        ]);
        $payout = WithdrawalRequest::create([
            'user_id' => $member->id, 'amount' => 100, 'status' => 'processing',
            'gateway' => 'razorpayx', 'gateway_reference_id' => 'provider-ref',
        ]);
        $event = fn ($reference) => json_encode(['payload' => ['payout' => ['entity' => [
            'id' => 'pout_test', 'reference_id' => $reference, 'status' => 'processed', 'utr' => 'UTR123',
        ]]]], JSON_THROW_ON_ERROR);
        $send = fn ($payload) => $this->call('POST', '/api/webhooks/razorpayx', [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_X_RAZORPAY_SIGNATURE' => hash_hmac('sha256', $payload, 'test-secret'),
        ], $payload);
        $send($event('manual-ref'))->assertOk();
        $this->assertSame('pending', $manual->fresh()->status);
        $send($event('provider-ref'))->assertOk();
        $send($event('provider-ref'))->assertOk();
        $this->assertSame('paid', $payout->fresh()->status);
        $this->assertSame('pout_test', $payout->fresh()->gateway_payout_id);
    }

    public function test_replaying_a_provider_payout_request_cannot_create_a_second_transfer(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        Http::fake();
        $member = User::factory()->create(['gender' => 'Woman']);
        $requestId = (string) \Illuminate\Support\Str::uuid();
        $record = WithdrawalRequest::create([
            'user_id' => $member->id, 'amount' => 25, 'status' => 'paid', 'gateway' => 'razorpayx',
            'idempotency_key' => $requestId,
        ]);
        $endpoint = '/api/admin/female-earnings/'.$member->id.'/payout';
        $headers = ['X-Admin-Key' => 'test-admin-key'];
        $this->postJson($endpoint, ['amount' => 25, 'requestId' => $requestId], $headers)
            ->assertOk()->assertJsonPath('payout.id', $record->id);
        $this->postJson($endpoint, ['amount' => 30, 'requestId' => $requestId], $headers)->assertConflict();
        $this->assertDatabaseCount('withdrawal_requests', 1);
        Http::assertNothingSent();
    }

    public function test_call_billing_records_compare_ledger_without_exposing_signal_data(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $caller = User::factory()->create();
        $callee = User::factory()->create();
        $call = CallSession::create([
            'caller_id' => $caller->id, 'callee_id' => $callee->id, 'kind' => 'audio',
            'status' => 'ended', 'started_at' => now(), 'duration_seconds' => 10,
            'billed_seconds' => 10, 'coins_charged' => 7, 'signal' => ['private' => 'not for reports'],
        ]);
        CoinTransaction::create([
            'user_id' => $caller->id, 'type' => 'audio', 'amount' => -6,
            'reference_type' => 'call_session', 'reference_id' => $call->id,
        ]);
        $endpoint = '/api/admin/call-usage/records?session='.$call->id;
        $this->getJson($endpoint)->assertUnauthorized();
        $this->getJson($endpoint, ['X-Admin-Key' => 'test-admin-key'])->assertOk()
            ->assertJsonPath('data.0.sessionCoins', 7)
            ->assertJsonPath('data.0.ledgerCoins', 6)
            ->assertJsonPath('data.0.differenceCoins', -1)
            ->assertJsonMissingPath('data.0.signal');
    }

    public function test_wallet_debits_record_actual_balance_change_and_preserve_the_policy_for_audit(): void
    {
        AppSetting::putMany(['earn_woman_share_pct' => 75, 'earn_admin_commission_pct' => 25]);
        $user = User::factory()->create(['coins' => 4]);
        $charge = CoinBilling::debit($user, 10, 'audio', refType: 'call_session', refId: 1);
        AppSetting::putMany(['earn_woman_share_pct' => 80, 'earn_admin_commission_pct' => 20]);
        $this->assertSame(-4.0, $charge->fresh()->amount);
        $this->assertSame(0.0, (float) $user->fresh()->coins);
        $this->assertEquals(10, $charge->meta['requestedDebitCoins']);
        $this->assertEquals(75, $charge->fresh()->meta['billingPolicy']['womanSharePct']);
        $this->assertEquals(25, $charge->fresh()->meta['billingPolicy']['adminCommissionPct']);
    }
}
