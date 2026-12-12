<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ReferralRewardService;
use App\Support\CoinBilling;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ReferralController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();
        abort_unless(CoinBilling::isWoman($user), 403, 'Refer & Earn is available for female members.');
        abort_unless(ReferralRewardService::enabled(), 404, 'Referral programme is currently disabled.');
        abort_unless(Schema::hasTable('referrals'), 503, 'Referral programme is not ready.');

        $code = ReferralRewardService::ensureCode($user);
        $rows = DB::table('referrals')->where('referrer_id', $user->id)->orderByDesc('id')->limit(100)->get();
        $required = ReferralRewardService::requiredEarningsInr();
        $reward = ReferralRewardService::rewardAmountInr();

        $items = $rows->map(function ($row) use ($required) {
            $eligible = (float) $row->eligible_earnings_inr;
            $need = (float) ($row->required_earnings_inr ?: $required);
            $progress = $need > 0 ? min(100, round(($eligible / $need) * 100, 1)) : 0;

            return [
                'id' => $row->id,
                'status' => $row->status,
                'code' => $row->code,
                'progressPct' => $progress,
                'requiredEarningsInr' => $need,
                'rewardAmountInr' => (float) $row->reward_amount_inr,
                'rewardedAt' => $row->rewarded_at,
                'registeredAt' => $row->registered_at,
            ];
        })->values();

        return response()->json([
            'enabled' => true,
            'code' => $code['code'] ?? null,
            'link' => $code['link'] ?? null,
            'requiredEarningsInr' => $required,
            'rewardAmountInr' => $reward,
            'message' => "Invite your friends and earn together! When your friend earns her first ₹{$required}, you'll receive a one-time ₹{$reward} referral bonus.",
            'stats' => [
                'total' => $rows->count(),
                'pending' => $rows->whereNotIn('status', ['reward_credited', 'ineligible'])->count(),
                'successful' => $rows->where('status', 'reward_credited')->count(),
                'totalEarningsInr' => round((float) $rows->where('status', 'reward_credited')->sum('reward_amount_inr'), 2),
                'potentialPendingInr' => round((float) $rows->whereNotIn('status', ['reward_credited', 'ineligible'])->sum('reward_amount_inr'), 2),
            ],
            'referrals' => $items,
        ]);
    }
}
