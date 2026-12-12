<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Models\User;
use App\Services\ReferralRewardService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AdminReferralController extends Controller
{
    public function index(Request $request)
    {
        abort_unless(Schema::hasTable('referrals'), 503, 'Referral programme is not ready.');

        $data = $request->validate([
            'status' => 'nullable|string|max:64',
            'q' => 'nullable|string|max:120',
            'page' => 'nullable|integer|min:1',
            'perPage' => 'nullable|integer|min:1|max:100',
        ]);

        $perPage = (int) ($data['perPage'] ?? 25);
        $page = (int) ($data['page'] ?? 1);
        $status = strtolower(trim((string) ($data['status'] ?? 'all')));
        $q = trim((string) ($data['q'] ?? ''));

        $query = DB::table('referrals')->orderByDesc('id');
        if ($status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }
        if ($q !== '') {
            $like = '%'.$q.'%';
            $query->where(function ($builder) use ($like, $q) {
                $builder->where('code', 'like', $like)
                    ->orWhere('referrer_id', is_numeric($q) ? (int) $q : -1)
                    ->orWhere('referred_id', is_numeric($q) ? (int) $q : -1)
                    ->orWhere('reward_transaction_ref', 'like', $like);
            });
        }

        $total = (clone $query)->count();
        $rows = $query->forPage($page, $perPage)->get();
        $userIds = $rows->pluck('referrer_id')->merge($rows->pluck('referred_id'))->unique()->filter()->values();
        $users = User::query()->whereIn('id', $userIds)->get(['id', 'name', 'display_name', 'email', 'verified'])->keyBy('id');

        $items = $rows->map(function ($row) use ($users) {
            $referrer = $users->get($row->referrer_id);
            $referred = $users->get($row->referred_id);

            return [
                'id' => $row->id,
                'code' => $row->code,
                'status' => $row->status,
                'referrer' => [
                    'id' => $row->referrer_id,
                    'name' => $referrer?->display_name ?: $referrer?->name,
                    'email' => $referrer?->email,
                ],
                'referred' => [
                    'id' => $row->referred_id,
                    'name' => $referred?->display_name ?: $referred?->name,
                    'email' => $referred?->email,
                    'verified' => (bool) ($referred?->verified),
                ],
                'eligibleEarningsInr' => (float) $row->eligible_earnings_inr,
                'requiredEarningsInr' => (float) $row->required_earnings_inr,
                'rewardAmountInr' => (float) $row->reward_amount_inr,
                'rewardedAt' => $row->rewarded_at,
                'registeredAt' => $row->registered_at,
                'rewardTransactionRef' => $row->reward_transaction_ref,
                'adminRemarks' => $row->admin_remarks ?? null,
            ];
        })->values();

        $counts = [
            'all' => DB::table('referrals')->count(),
            'pending' => DB::table('referrals')->whereNotIn('status', ['reward_credited', 'ineligible'])->count(),
            'reward_credited' => DB::table('referrals')->where('status', 'reward_credited')->count(),
            'ineligible' => DB::table('referrals')->where('status', 'ineligible')->count(),
        ];

        return response()->json([
            'items' => $items,
            'counts' => $counts,
            'stats' => [
                'totalReferrals' => $counts['all'],
                'pending' => $counts['pending'],
                'successful' => $counts['reward_credited'],
                'totalRewardsCreditedInr' => round((float) DB::table('referrals')->whereNotNull('rewarded_at')->sum('reward_amount_inr'), 2),
                'potentialPendingInr' => round((float) DB::table('referrals')->whereNotIn('status', ['reward_credited', 'ineligible'])->sum('reward_amount_inr'), 2),
            ],
            'meta' => [
                'page' => $page,
                'perPage' => $perPage,
                'total' => $total,
                'lastPage' => max(1, (int) ceil($total / $perPage)),
            ],
        ]);
    }

    public function settings()
    {
        return response()->json([
            'settings' => $this->settingsPayload(),
        ]);
    }

    public function updateSettings(Request $request)
    {
        $data = $request->validate([
            'enabled' => 'nullable|boolean',
            'requiredEarningsInr' => 'nullable|numeric|min:1|max:100000',
            'rewardAmountInr' => 'nullable|numeric|min:0|max:100000',
            'requireGenderVerification' => 'nullable|boolean',
            'maxReferralsPerUser' => 'nullable|integer|min:0|max:100000',
            'validityDays' => 'nullable|integer|min:0|max:3650',
            'autoApprove' => 'nullable|boolean',
        ]);

        $pairs = [];
        if (array_key_exists('enabled', $data)) {
            $pairs['referral_program_enabled'] = $data['enabled'] ? '1' : '0';
        }
        if (array_key_exists('requiredEarningsInr', $data)) {
            $pairs['referral_required_earnings_inr'] = (string) round((float) $data['requiredEarningsInr'], 2);
        }
        if (array_key_exists('rewardAmountInr', $data)) {
            $pairs['referral_reward_inr'] = (string) round((float) $data['rewardAmountInr'], 2);
        }
        if (array_key_exists('requireGenderVerification', $data)) {
            $pairs['referral_require_gender_verification'] = $data['requireGenderVerification'] ? '1' : '0';
        }
        if (array_key_exists('maxReferralsPerUser', $data)) {
            $pairs['referral_max_per_user'] = (string) (int) $data['maxReferralsPerUser'];
        }
        if (array_key_exists('validityDays', $data)) {
            $pairs['referral_validity_days'] = (string) (int) $data['validityDays'];
        }
        if (array_key_exists('autoApprove', $data)) {
            $pairs['referral_auto_approve'] = $data['autoApprove'] ? '1' : '0';
        }

        if ($pairs) {
            AppSetting::putMany($pairs);
        }

        return response()->json([
            'settings' => $this->settingsPayload(),
            'message' => 'Referral settings saved.',
        ]);
    }

    public function update(Request $request, int $id)
    {
        abort_unless(Schema::hasTable('referrals'), 503, 'Referral programme is not ready.');

        $data = $request->validate([
            'status' => 'nullable|string|max:64',
            'remarks' => 'nullable|string|max:500',
            'creditNow' => 'nullable|boolean',
        ]);

        $row = DB::table('referrals')->where('id', $id)->first();
        abort_unless($row, 404);

        $updates = ['updated_at' => now()];
        if (Schema::hasColumn('referrals', 'admin_remarks') && array_key_exists('remarks', $data)) {
            $updates['admin_remarks'] = $data['remarks'];
        }
        if (! empty($data['status'])) {
            $updates['status'] = $data['status'];
        }
        DB::table('referrals')->where('id', $id)->update($updates);

        if (! empty($data['creditNow'])) {
            ReferralRewardService::creditReward($id, force: true);
        } elseif (! empty($data['status']) && $data['status'] === 'target_achieved') {
            $referred = User::query()->find($row->referred_id);
            if ($referred) {
                ReferralRewardService::evaluateForUser($referred);
            }
        }

        $fresh = DB::table('referrals')->where('id', $id)->first();

        return response()->json([
            'item' => $fresh,
            'message' => 'Referral updated.',
        ]);
    }

    /** @return array<string, mixed> */
    private function settingsPayload(): array
    {
        return [
            'enabled' => ReferralRewardService::enabled(),
            'eligibleReferrer' => 'female',
            'eligibleReferred' => 'female',
            'requiredEarningsInr' => ReferralRewardService::requiredEarningsInr(),
            'rewardAmountInr' => ReferralRewardService::rewardAmountInr(),
            'rewardFrequency' => 'one_time',
            'requireGenderVerification' => (bool) AppSetting::getFloat('referral_require_gender_verification', 1),
            'autoApprove' => (bool) AppSetting::getFloat('referral_auto_approve', 1),
            'maxReferralsPerUser' => (int) AppSetting::getFloat('referral_max_per_user', 0),
            'validityDays' => (int) AppSetting::getFloat('referral_validity_days', 0),
        ];
    }
}
