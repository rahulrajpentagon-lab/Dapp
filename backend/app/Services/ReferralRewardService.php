<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\User;
use App\Support\CoinBilling;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class ReferralRewardService
{
    public static function enabled(): bool
    {
        return (bool) AppSetting::getFloat('referral_program_enabled', 1);
    }

    public static function requiredEarningsInr(): float
    {
        return max(1, round(AppSetting::getFloat('referral_required_earnings_inr', 200), 2));
    }

    public static function rewardAmountInr(): float
    {
        return max(0, round(AppSetting::getFloat('referral_reward_inr', 20), 2));
    }

    public static function autoApprove(): bool
    {
        return (bool) AppSetting::getFloat('referral_auto_approve', 1);
    }

    public static function maxReferralsPerUser(): int
    {
        return max(0, (int) AppSetting::getFloat('referral_max_per_user', 0));
    }

    public static function validityDays(): int
    {
        return max(0, (int) AppSetting::getFloat('referral_validity_days', 0));
    }

    public static function ensureCode(User $user): ?array
    {
        if (! self::enabled() || ! CoinBilling::isWoman($user) || ! Schema::hasTable('referral_codes')) {
            return null;
        }

        $existing = DB::table('referral_codes')->where('user_id', $user->id)->first();
        if ($existing) {
            return [
                'code' => $existing->code,
                'link' => url('/r/'.$existing->code),
            ];
        }

        $code = strtoupper(Str::random(8));
        while (DB::table('referral_codes')->where('code', $code)->exists()) {
            $code = strtoupper(Str::random(8));
        }

        DB::table('referral_codes')->insert([
            'user_id' => $user->id,
            'code' => $code,
            'share_path' => '/r/'.$code,
            'active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return ['code' => $code, 'link' => url('/r/'.$code)];
    }

    public static function attachOnRegister(User $referred, ?string $code): void
    {
        if (! self::enabled() || ! Schema::hasTable('referrals') || ! $code) {
            return;
        }

        $code = strtoupper(trim($code));
        $row = DB::table('referral_codes')->where('code', $code)->where('active', true)->first();
        if (! $row || (int) $row->user_id === (int) $referred->id) {
            return;
        }

        $referrer = User::query()->find($row->user_id);
        if (! $referrer || ! CoinBilling::isWoman($referrer) || ! CoinBilling::isWoman($referred)) {
            return;
        }

        if (DB::table('referrals')->where('referred_id', $referred->id)->exists()) {
            return;
        }

        $max = self::maxReferralsPerUser();
        if ($max > 0) {
            $count = (int) DB::table('referrals')->where('referrer_id', $referrer->id)->count();
            if ($count >= $max) {
                return;
            }
        }

        DB::table('referrals')->insert([
            'referrer_id' => $referrer->id,
            'referred_id' => $referred->id,
            'code' => $code,
            'status' => 'registered',
            'eligible_earnings_inr' => 0,
            'required_earnings_inr' => self::requiredEarningsInr(),
            'reward_amount_inr' => self::rewardAmountInr(),
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public static function evaluateForUser(User $referred): void
    {
        if (! self::enabled() || ! Schema::hasTable('referrals') || ! CoinBilling::isWoman($referred)) {
            return;
        }

        $referral = DB::table('referrals')->where('referred_id', $referred->id)->first();
        if (! $referral || $referral->rewarded_at || $referral->status === 'reward_credited' || $referral->status === 'ineligible') {
            return;
        }

        $validityDays = self::validityDays();
        if ($validityDays > 0 && $referral->registered_at) {
            $expiresAt = \Illuminate\Support\Carbon::parse($referral->registered_at)->addDays($validityDays);
            if (now()->greaterThan($expiresAt)) {
                $expireUpdate = [
                    'status' => 'ineligible',
                    'updated_at' => now(),
                ];
                if (Schema::hasColumn('referrals', 'admin_remarks')) {
                    $expireUpdate['admin_remarks'] = trim((string) ($referral->admin_remarks ?? '').' Expired after '.$validityDays.' days.');
                }
                DB::table('referrals')->where('id', $referral->id)->update($expireUpdate);

                return;
            }
        }

        if (AppSetting::getFloat('referral_require_gender_verification', 1) && ! $referred->verified) {
            DB::table('referrals')->where('id', $referral->id)->update([
                'status' => 'verification_pending',
                'updated_at' => now(),
            ]);

            return;
        }

        $eligible = self::eligibleEarningsInr($referred);
        $required = (float) ($referral->required_earnings_inr ?: self::requiredEarningsInr());
        $status = $eligible >= $required ? 'target_achieved' : 'earning_in_progress';

        DB::table('referrals')->where('id', $referral->id)->update([
            'eligible_earnings_inr' => $eligible,
            'status' => $status,
            'verified_at' => $referred->verified ? ($referral->verified_at ?: now()) : null,
            'target_achieved_at' => $eligible >= $required ? ($referral->target_achieved_at ?: now()) : null,
            'updated_at' => now(),
        ]);

        if ($eligible >= $required && self::autoApprove()) {
            self::creditReward((int) $referral->id);
        }
    }

    public static function eligibleEarningsInr(User $user): float
    {
        // Talk/communication earnings only — never include referral bonuses.
        $ledger = CoinBilling::womanEarningsLedger($user);
        $breakdown = $ledger['breakdown'] ?? [];

        return round(
            (float) ($breakdown['chat'] ?? 0)
            + (float) ($breakdown['audio'] ?? 0)
            + (float) ($breakdown['video'] ?? 0),
            2
        );
    }

    /**
     * Credits a one-time referral bonus into the woman's earnings ledger via referrals.rewarded_at.
     * Does not touch men's wallet coins. Idempotent under row lock.
     */
    public static function creditReward(int $referralId, bool $force = false): bool
    {
        return (bool) DB::transaction(function () use ($referralId, $force) {
            $referral = DB::table('referrals')->where('id', $referralId)->lockForUpdate()->first();
            if (! $referral || $referral->rewarded_at || $referral->reward_transaction_ref) {
                return false;
            }

            if (! $force && ! self::autoApprove() && $referral->status !== 'target_achieved') {
                return false;
            }

            $referrer = User::query()->lockForUpdate()->find($referral->referrer_id);
            $referred = User::query()->find($referral->referred_id);
            if (! $referrer || ! $referred || ! $referred->verified) {
                return false;
            }

            $amount = (float) ($referral->reward_amount_inr ?: self::rewardAmountInr());
            if ($amount <= 0) {
                return false;
            }

            $ref = 'referral_bonus_'.$referral->id;

            DB::table('referrals')->where('id', $referral->id)->update([
                'status' => 'reward_credited',
                'rewarded_at' => now(),
                'reward_transaction_ref' => $ref,
                'reward_amount_inr' => $amount,
                'updated_at' => now(),
            ]);

            CoinBilling::forgetAdminMoneyCaches();

            return true;
        }, 3);
    }
}
