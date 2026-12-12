<?php

namespace Tests\Feature;

use App\Models\AdminAccount;
use App\Models\CoinTransaction;
use App\Models\TalkPayment;
use App\Models\User;
use App\Support\AdminSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdminRechargeTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): array
    {
        config(['app.admin_email' => 'owner@example.test', 'app.admin_key' => 'service-admin-key']);
        $admin = AdminAccount::create(['email' => 'owner@example.test', 'is_owner' => true]);
        $admin->forceFill(['password' => 'test-admin-password'])->save();
        return ['X-Admin-Key' => AdminSession::issue($admin)];
    }

    private function payment(User $user, string $status = 'pending', array $extra = []): TalkPayment
    {
        return TalkPayment::create([
            'user_id' => $user->id, 'plan_key' => 'test', 'amount' => 101,
            'status' => $status, 'currency' => 'INR', 'demo' => false,
            'meta' => array_replace([
                'type' => 'coin_purchase', 'provider' => 'razorpay', 'coins' => 120,
                'priceInr' => 100.75, 'razorpay' => ['order_id' => 'order_verified'],
            ], $extra),
        ]);
    }

    public function test_reports_keep_gateway_cash_ledger_and_recipient_separate_and_export_the_same_range(): void
    {
        $this->travelTo(now('Asia/Kolkata')->setTime(0, 15));
        $headers = $this->owner();
        $user = User::factory()->create(['coins' => 84.25, 'name' => 'Payer', 'phone' => '9876543210']);
        $peer = User::factory()->create(['gender' => 'Woman', 'name' => 'Recipient']);
        $yesterday = $this->payment($user, 'paid');
        $yesterday->forceFill(['created_at' => now()->subDay(), 'updated_at' => now()->subDay()])->save();
        $paid = $this->payment($user, 'paid');
        $pending = $this->payment($user);
        CoinTransaction::create(['user_id' => $user->id, 'amount' => 120, 'type' => 'purchase',
            'balance_after' => 127, 'reference_type' => 'talk_payment', 'reference_id' => $paid->id]);
        CoinTransaction::create(['user_id' => $user->id, 'amount' => -42.75, 'type' => 'message_voice',
            'balance_after' => 84.25, 'reference_type' => 'message', 'reference_id' => 5,
            'meta' => ['earnerId' => $peer->id, 'billingPolicy' => ['womanSharePct' => 60, 'adminCommissionPct' => 40, 'rupeesPerCoin' => 1]]]);
        CoinTransaction::create(['user_id' => $user->id, 'amount' => -10, 'type' => 'adjust', 'balance_after' => 84.25]);

        $this->getJson('/api/admin/recharges')->assertUnauthorized();
        $this->getJson('/api/admin/recharges', ['X-Admin-Key' => 'service-admin-key'])->assertForbidden();
        $this->getJson('/api/admin/recharges', $headers)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $pending->id)->assertJsonPath('data.1.amount', 100.75)
            ->assertJsonPath('data.1.walletCredit', 'credited');
        $this->getJson('/api/admin/recharges?tab=overview', $headers)->assertOk()
            ->assertJsonPath('todayRecharge', 100.75)->assertJsonPath('todaySpending', 42.75)
            ->assertJsonPath('pendingAmount', 100.75)->assertJsonPath('lifetimeRecharge', 201.5);
        $this->getJson('/api/admin/recharges?tab=spending&recipient='.$peer->id, $headers)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.recipientId', $peer->id)
            ->assertJsonPath('data.0.recipientEarningsEstimate', 25.65);
        $this->getJson('/api/admin/recharges/payments/'.$paid->id, $headers)->assertOk()
            ->assertJsonPath('credit.balanceBefore', 7)->assertJsonPath('member.balance', 84.25);
        $export = $this->get('/api/admin/recharges/export?format=csv&period=yesterday', $headers)->assertOk();
        $this->assertStringContainsString('100.75', $export->streamedContent());
        $this->get('/api/admin/recharges/export?format=excel&tab=wallets', $headers)->assertDownload('ixoya-wallets.xml');
    }

    public function test_adjustment_requires_a_super_admin_and_records_one_reversible_entry(): void
    {
        $owner = $this->owner();
        $user = User::factory()->create(['coins' => 50]);
        $url = '/api/admin/recharges/members/'.$user->id.'/adjust';
        $payload = ['confirmed' => true, 'reason' => 'Correct a recorded discrepancy', 'amount' => '-15.40', 'request_id' => (string) Str::uuid()];
        $this->postJson($url, $payload, ['X-Admin-Key' => 'service-admin-key'])->assertForbidden();
        $this->postJson($url, array_replace($payload, ['reason' => '']), $owner)->assertUnprocessable();
        $this->postJson($url, $payload, $owner)->assertCreated()->assertJsonPath('balance', 34.6);
        $this->postJson($url, $payload, $owner)->assertOk()->assertJsonPath('balance', 34.6);
        $this->postJson($url, array_replace($payload, ['amount' => '-20.00']), $owner)->assertConflict();
        $this->assertDatabaseCount('wallet_finance_audits', 1);
        $this->assertDatabaseCount('coin_transactions', 1);
    }

    public function test_recheck_credits_only_the_matching_captured_payment_once(): void
    {
        $owner = $this->owner();
        config(['services.razorpay.enabled' => true, 'services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret']);
        $user = User::factory()->create(['coins' => 0]);
        $payment = $this->payment($user);
        Http::fake([
            'https://api.razorpay.com/v1/orders/order_verified' => Http::response(['id' => 'order_verified', 'amount' => 10075, 'currency' => 'INR', 'status' => 'paid']),
            'https://api.razorpay.com/v1/orders/order_verified/payments' => Http::response(['items' => [[
                'id' => 'pay_verified', 'order_id' => 'order_verified', 'amount' => 10075, 'currency' => 'INR', 'status' => 'captured',
            ]]]),
        ]);
        $url = '/api/admin/recharges/payments/'.$payment->id.'/recheck';
        $reason = ['confirmed' => true, 'reason' => 'Compare order against the provider'];
        $this->postJson($url, $reason, $owner)->assertOk()->assertJsonPath('payment.walletCredit', 'credited');
        $this->postJson($url, $reason, $owner)->assertOk()->assertJsonPath('payment.walletCredit', 'credited');
        $this->assertEquals(120, $user->fresh()->coins);
        $this->assertDatabaseCount('coin_transactions', 1);
    }

    public function test_webhook_requires_a_configured_signature_and_rejects_mismatched_captures(): void
    {
        config(['services.razorpay.enabled' => true, 'services.razorpay.key_id' => 'test',
            'services.razorpay.key_secret' => 'secret', 'services.razorpay.webhook_secret' => '']);
        $member = User::factory()->create(['coins' => 0]);
        $this->payment($member);
        $payload = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => [
            'id' => 'pay_wrong', 'order_id' => 'order_verified',
        ]]]]);
        $call = fn () => $this->call('POST', '/api/webhooks/razorpay', [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_X_RAZORPAY_SIGNATURE' => hash_hmac('sha256', $payload, 'webhook-secret'),
        ], $payload);
        $call()->assertStatus(400);
        config(['services.razorpay.webhook_secret' => 'webhook-secret']);
        Http::fake(['https://api.razorpay.com/v1/payments/pay_wrong' => Http::response([
            'id' => 'pay_wrong', 'order_id' => 'order_wrong', 'amount' => 10075, 'currency' => 'INR', 'status' => 'captured',
        ])]);
        $call()->assertStatus(500);
        $this->assertDatabaseCount('coin_transactions', 0);
    }

    public function test_full_refund_reserves_the_uncredited_checkout_and_cannot_send_twice(): void
    {
        $owner = $this->owner();
        config(['services.razorpay.enabled' => true, 'services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret']);
        $member = User::factory()->create(['coins' => 20]);
        $payment = $this->payment($member);
        $credited = $this->payment($member, 'paid');
        $url = '/api/admin/recharges/payments/'.$payment->id.'/refund';
        $key = (string) Str::uuid();
        $payload = ['confirmed' => true, 'reason' => 'Confirmed duplicate customer checkout', 'request_id' => $key];
        $captured = ['id' => 'pay_refund', 'order_id' => 'order_verified', 'amount' => 10075, 'currency' => 'INR', 'status' => 'captured'];
        Http::fake([
            'https://api.razorpay.com/v1/orders/order_verified/payments' => Http::response(['items' => [$captured]]),
            'https://api.razorpay.com/v1/payments/pay_refund/refund' => function ($request) use ($key, $payment) {
                $this->assertTrue($request->hasHeader('X-Refund-Idempotency', $key));
                $this->assertSame('refund_pending', $payment->fresh()->status);
                return Http::response(['id' => 'rfnd_verified', 'payment_id' => 'pay_refund', 'amount' => 10075, 'status' => 'processed']);
            },
        ]);
        $this->postJson('/api/admin/recharges/payments/'.$credited->id.'/refund', $payload, $owner)->assertUnprocessable();
        $this->postJson($url, $payload, $owner)->assertOk()->assertJsonPath('payment.refundedAmount', 100.75)
            ->assertJsonPath('payment.status', 'refunded');
        $this->postJson($url, $payload, $owner)->assertOk();
        Http::assertSentCount(2);
        $this->assertEquals(20, $member->fresh()->coins);
        $this->assertDatabaseCount('coin_transactions', 0);
        $this->assertDatabaseCount('wallet_finance_audits', 2);
    }

    public function test_signed_capture_credits_once_without_a_member_session_and_ignores_late_failures(): void
    {
        config(['services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret',
            'services.razorpay.webhook_secret' => 'webhook-secret']);
        $member = User::factory()->create(['coins' => 0]);
        $payment = $this->payment($member);
        Http::fake(['https://api.razorpay.com/v1/payments/pay_captured' => Http::response([
            'id' => 'pay_captured', 'order_id' => 'order_verified', 'currency' => 'INR', 'amount' => 10075,
            'status' => 'captured', 'notes' => ['payment_id' => (string) $payment->id],
        ])]);

        foreach (['payment.captured', 'payment.failed', 'payment.captured', 'order.paid'] as $event) {
            $raw = json_encode(['event' => $event, 'payload' => ['payment' => ['entity' => [
                'id' => 'pay_captured', 'order_id' => 'order_verified',
            ]]]], JSON_THROW_ON_ERROR);
            $this->call('POST', '/api/webhooks/razorpay', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_RAZORPAY_SIGNATURE' => hash_hmac('sha256', $raw, 'webhook-secret'),
            ], $raw)->assertOk();
        }

        $this->assertEquals(120, $member->fresh()->coins);
        $this->assertSame('paid', $payment->fresh()->status);
        $this->assertDatabaseCount('wallet_razorpay_captures', 1);
        $this->assertDatabaseCount('coin_transactions', 1);
        $this->assertDatabaseHas('notifications', ['user_id' => $member->id, 'type' => 'wallet_recharge']);
        $this->assertDatabaseCount('notifications', 1);

        $other = User::factory()->create(['status' => 'active', 'registration_complete' => true]);
        \Laravel\Sanctum\Sanctum::actingAs($other);
        $this->getJson('/api/wallet/recharges')->assertOk()->assertJsonCount(0, 'recharges');
    }

    public function test_wallet_and_capture_reservation_roll_back_when_notification_write_fails(): void
    {
        config(['services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret',
            'services.razorpay.webhook_secret' => 'webhook-secret']);
        $member = User::factory()->create(['coins' => 0]);
        $payment = $this->payment($member);
        Http::fake(['https://api.razorpay.com/v1/payments/pay_rollback' => Http::response([
            'id' => 'pay_rollback', 'order_id' => 'order_verified', 'currency' => 'INR', 'amount' => 10075,
            'status' => 'captured',
        ])]);
        $failWrite = true;
        \App\Models\AppNotification::creating(function () use (&$failWrite) {
            if ($failWrite) throw new \RuntimeException('Simulated notification insert failure');
        });
        $raw = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => [
            'id' => 'pay_rollback', 'order_id' => 'order_verified',
        ]]]], JSON_THROW_ON_ERROR);
        $send = fn () => $this->call('POST', '/api/webhooks/razorpay', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_RAZORPAY_SIGNATURE' => hash_hmac('sha256', $raw, 'webhook-secret'),
        ], $raw);

        $send()->assertStatus(500);
        $this->assertSame('pending', $payment->fresh()->status);
        $this->assertEquals(0, $member->fresh()->coins);
        $this->assertDatabaseCount('wallet_razorpay_captures', 0);
        $this->assertDatabaseCount('coin_transactions', 0);

        $failWrite = false;
        $send()->assertOk();
        $send()->assertOk();
        $this->assertEquals(120, $member->fresh()->coins);
        $this->assertDatabaseCount('coin_transactions', 1);
        $this->assertDatabaseCount('notifications', 1);
    }

    public function test_scheduled_recovery_retries_old_paid_rows_without_crediting_authorized_payments(): void
    {
        config(['services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret']);
        $member = User::factory()->create(['coins' => 0]);
        $payment = $this->payment($member, 'paid');
        $payment->forceFill(['created_at' => now()->subMonths(5)])->save();
        $attempt = ['id' => 'pay_legacy', 'order_id' => 'order_verified', 'amount' => 10075, 'currency' => 'INR'];
        Http::fake(['https://api.razorpay.com/v1/orders/order_verified/payments' => Http::sequence()
            ->pushStatus(503)
            ->push(['items' => [array_merge($attempt, ['status' => 'authorized'])]])
            ->push(['items' => [array_merge($attempt, ['status' => 'captured'])]])
            ->push(['items' => [array_merge($attempt, ['status' => 'captured'])]])
        ]);
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->assertDatabaseCount('coin_transactions', 0);
        $this->travel(6)->minutes();
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->assertDatabaseCount('coin_transactions', 0);
        $this->travel(3)->days();
        $this->artisan('wallet:reconcile-razorpay', ['--dry-run' => true])->assertSuccessful();
        $this->assertDatabaseCount('coin_transactions', 0);
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->assertEquals(120, $member->fresh()->coins);
        $this->assertDatabaseCount('coin_transactions', 1);
    }

    public function test_scheduled_poll_recovers_a_recent_order_without_client_confirmation(): void
    {
        config(['services.razorpay.enabled' => true, 'services.razorpay.key_id' => 'test', 'services.razorpay.key_secret' => 'secret']);
        $member = User::factory()->create(['coins' => 0]);
        $payment = $this->payment($member);
        $payment->forceFill(['created_at' => now()->subMinutes(10)])->save();
        Http::fake(['https://api.razorpay.com/v1/orders/order_verified/payments' => Http::response(['items' => [[
            'id' => 'pay_schedule', 'order_id' => 'order_verified', 'amount' => 10075, 'currency' => 'INR', 'status' => 'captured',
        ]]])]);
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->artisan('wallet:reconcile-razorpay')->assertSuccessful();
        $this->assertSame('paid', $payment->fresh()->status);
        $this->assertDatabaseCount('coin_transactions', 1);
    }
}
