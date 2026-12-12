<?php

namespace Tests\Feature;

use App\Models\AppSetting;
use App\Models\TalkUsage;
use App\Models\User;
use App\Services\ReferralRewardService;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ReferralProgramTest extends TestCase
{
    use RefreshDatabase;

    public function test_referral_reward_credits_earnings_once_and_blocks_self_referral(): void
    {
        if (! Schema::hasTable('referrals') || ! Schema::hasTable('referral_codes')) {
            $this->markTestSkipped('Referral tables missing.');
        }

        AppSetting::putMany([
            'referral_program_enabled' => '1',
            'referral_required_earnings_inr' => '200',
            'referral_reward_inr' => '20',
            'referral_require_gender_verification' => '1',
            'referral_auto_approve' => '1',
        ]);

        $referrer = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'verified' => true,
        ]);
        $code = ReferralRewardService::ensureCode($referrer);
        $this->assertNotNull($code);

        ReferralRewardService::attachOnRegister($referrer, $code['code']);
        $this->assertSame(0, (int) DB::table('referrals')->where('referrer_id', $referrer->id)->count());

        $referred = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'verified' => true,
        ]);
        ReferralRewardService::attachOnRegister($referred, $code['code']);
        $this->assertSame(1, (int) DB::table('referrals')->where('referred_id', $referred->id)->count());

        $sender = User::factory()->create(['gender' => 'Man']);
        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => $sender->id,
            'peer_id' => $referred->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 500,
            'started_at' => $settledAt,
            'ended_at' => $settledAt,
        ]);

        ReferralRewardService::evaluateForUser($referred);
        $row = DB::table('referrals')->where('referred_id', $referred->id)->first();
        $this->assertSame('reward_credited', $row->status);
        $this->assertNotNull($row->rewarded_at);
        $this->assertSame('referral_bonus_'.$row->id, $row->reward_transaction_ref);

        $before = (float) CoinBilling::earningsPayload($referrer)['totalEarningsInr'];
        $this->assertGreaterThanOrEqual(20, $before);
        $breakdown = CoinBilling::womanEarningsLedger($referrer)['breakdown'];
        $this->assertEqualsWithDelta(20.0, (float) ($breakdown['referral'] ?? 0), 0.01);

        $this->assertFalse(ReferralRewardService::creditReward((int) $row->id));
        ReferralRewardService::evaluateForUser($referred);
        $this->assertSame(1, (int) DB::table('referrals')->where('referrer_id', $referrer->id)->whereNotNull('rewarded_at')->count());
    }

    public function test_referral_auto_approve_off_leaves_target_achieved_until_admin_credits(): void
    {
        if (! Schema::hasTable('referrals') || ! Schema::hasTable('referral_codes')) {
            $this->markTestSkipped('Referral tables missing.');
        }

        AppSetting::putMany([
            'referral_program_enabled' => '1',
            'referral_required_earnings_inr' => '50',
            'referral_reward_inr' => '20',
            'referral_require_gender_verification' => '0',
            'referral_auto_approve' => '0',
        ]);

        $referrer = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true, 'verified' => true,
        ]);
        $referred = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true, 'verified' => true,
        ]);
        $code = ReferralRewardService::ensureCode($referrer);
        ReferralRewardService::attachOnRegister($referred, $code['code']);

        $settledAt = now('Asia/Kolkata')->subDay();
        TalkUsage::create([
            'user_id' => User::factory()->create(['gender' => 'Man'])->id,
            'peer_id' => $referred->id,
            'kind' => 'chat',
            'status' => 'ended',
            'messages_sent' => 500,
            'started_at' => $settledAt,
            'ended_at' => $settledAt,
        ]);

        ReferralRewardService::evaluateForUser($referred);
        $row = DB::table('referrals')->where('referred_id', $referred->id)->first();
        $this->assertSame('target_achieved', $row->status);
        $this->assertNull($row->rewarded_at);

        $this->assertTrue(ReferralRewardService::creditReward((int) $row->id, force: true));
        $this->assertNotNull(DB::table('referrals')->where('id', $row->id)->value('rewarded_at'));
    }
}
