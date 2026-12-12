<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Support\CoinBilling;
use Illuminate\Http\Request;
use Illuminate\Pagination\Cursor;
use Illuminate\Support\Facades\DB;

class EarningsController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();

        if (! CoinBilling::isWoman($user)) {
            return response()->json([
                'message' => 'Earnings are available for women members.',
                'earnings' => $this->withCurrentEarningRates(CoinBilling::earningsPayload($user)),
                'withdrawals' => [],
                'activity' => [],
                'canWithdraw' => false,
                'hasBank' => false,
            ], 403);
        }

        if ($request->boolean('summary')) {
            return response()->json(['earnings' => ['todayEarningsInr' => CoinBilling::todayEarningsInr($user)]]);
        }

        $ledger = CoinBilling::womanEarningsLedger($user);
        $payload = $this->withCurrentEarningRates(CoinBilling::earningsPayload($user, ledger: $ledger));
        $hasBank = CoinBilling::hasBankDetails($user);

        // Payout history is loaded separately in pages — keep this payload light.
        $days = self::slimEarningsDays($ledger['days'] ?? []);

        $pendingExists = $this->hasPendingWithdrawal($user);

        return response()->json([
            'earnings' => $payload,
            'withdrawals' => [],
            'activity' => [],
            'days' => $days,
            'hasBank' => $hasBank,
            'payoutPending' => $pendingExists,
            'payoutVerified' => CoinBilling::payoutVerified($user),
            'bankVerificationStatus' => strtolower((string) ($user->bank_verification_status ?? 'unverified')),
            'bankVerificationRemarks' => $user->bank_verification_remarks,
            'payoutVideoVerificationEnabled' => AppSetting::payoutVideoVerificationEnabled(),
            'payoutReverificationRequired' => (bool) $user->payout_reverification_required,
            'payoutVerificationPending' => WithdrawalRequest::where('user_id', $user->id)
                ->whereNotNull('verification_video_path')->where('status', 'pending')->exists(),
            'canWithdraw' => CoinBilling::canRequestWithdraw($user)
                && CoinBilling::payoutVerified($user)
                && $payload['availableInr'] >= CoinBilling::minWithdrawInr()
                && ! $pendingExists,
            'message' => $hasBank
                ? (CoinBilling::bankAccountVerified($user)
                    ? null
                    : 'Your bank account is pending verification. Withdrawals unlock after admin approval.')
                : 'Add bank details in your profile to enable withdrawals. Earnings are still tracked.',
        ]);
    }

    public function withdrawals(Request $request)
    {
        $user = $request->user();
        abort_unless(CoinBilling::isWoman($user), 403);
        $data = $request->validate([
            'status' => 'nullable|in:all,pending,paid,rejected',
            'cursor' => 'nullable|string|max:512',
        ]);
        $query = WithdrawalRequest::where('user_id', $user->id)->whereNotNull('created_at');
        $status = $data['status'] ?? 'all';
        if ($status === 'pending') {
            $query->whereIn('status', ['pending', 'approved', 'processing']);
        } elseif ($status !== 'all') {
            $query->where('status', $status);
        }
        $query->orderByDesc('created_at')->orderByDesc('id');

        $cursor = null;
        if (! empty($data['cursor'])) {
            $parameters = json_decode(base64_decode(strtr($data['cursor'], '-_', '+/')), true);
            abort_unless(
                ($parameters['_pointsToNextItems'] ?? false) === true
                    && is_string($parameters['created_at'] ?? null)
                    && is_numeric($parameters['id'] ?? null),
                422,
                'Invalid payout history cursor.',
            );
            $cursor = new Cursor(['created_at' => $parameters['created_at'], 'id' => (int) $parameters['id']]);
        }

        $page = $query->cursorPaginate(10, ['*'], 'cursor', $cursor);

        return response()->json([
            'withdrawals' => $page->getCollection()->map(fn (WithdrawalRequest $row) => $row->toArraySummary())->values(),
            'nextCursor' => $page->nextCursor()?->encode(),
        ]);
    }

    public function dayActivity(Request $request)
    {
        $user = $request->user();
        abort_unless(CoinBilling::isWoman($user), 403);
        $data = $request->validate([
            'date' => 'required|date_format:Y-m-d',
            'cursor' => 'nullable|string|max:64',
        ]);

        $beforeId = null;
        if (! empty($data['cursor'])) {
            abort_unless(ctype_digit($data['cursor']), 422, 'Invalid activity cursor.');
            $beforeId = (int) $data['cursor'];
        }

        return response()->json(CoinBilling::womanDayActivity($user, $data['date'], $beforeId, 15));
    }

    public function withdraw(Request $request)
    {
        $userId = $request->user()->id;
        $data = $request->validate([
            'amount' => 'required|numeric|min:'.CoinBilling::minWithdrawInr(),
            'note' => 'nullable|string|max:400',
        ]);

        $row = DB::transaction(function () use ($data, $userId) {
            $user = User::query()->lockForUpdate()->findOrFail($userId);
            $available = $this->assertWithdrawalEligible($user);
            abort_if(AppSetting::payoutVideoVerificationEnabled() && ! CoinBilling::payoutVerified($user),
                422, 'Record your payout verification video first.');
            $amount = round((float) $data['amount'], 2);
            abort_if($amount > $available, 422, 'Amount exceeds the available balance.');

            return WithdrawalRequest::create([
                'user_id' => $userId,
                'amount' => $amount,
                'status' => 'pending',
                'note' => $data['note'] ?? null,
                'bank_snapshot' => $this->bankSnapshot($user),
            ]);
        });

        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => 'Withdrawal request submitted. We will transfer your earnings after review.',
            'withdrawal' => $row->toArraySummary(),
            'earnings' => $this->withCurrentEarningRates(CoinBilling::earningsPayload($request->user()->fresh())),
            'canWithdraw' => false,
        ]);
    }

    public function verificationChallenge(Request $request)
    {
        $request->merge(['purpose' => 'withdrawal']);

        return app(GenderVerificationController::class)->challenge($request);
    }

    public function submitVerification(Request $request)
    {
        $request->merge(['purpose' => 'withdrawal']);
        $response = app(GenderVerificationController::class)->submit($request);
        $payload = $response->getData(true);
        $latest = WithdrawalRequest::query()
            ->where('user_id', $request->user()->id)
            ->whereNotNull('verification_video_path')
            ->latest('id')
            ->first();

        return response()->json([
            'message' => $payload['message'] ?? 'Verification in progress',
            'withdrawal' => $latest?->toArraySummary(),
            'verification' => $payload['verification'] ?? null,
        ], $response->getStatusCode());
    }

    private function bankSnapshot(User $user): array
    {
        return [
            'legalName' => $user->legal_name,
            'bankName' => $user->bank_name,
            'accountNumber' => $user->account_number,
            'ifsc' => $user->ifsc,
        ];
    }

    private function assertWithdrawalEligible(User $user): float
    {
        abort_unless(CoinBilling::hasBankDetails($user), 422, 'Add your bank details before requesting a withdrawal.');
        abort_unless(CoinBilling::bankAccountVerified($user), 422, 'Your bank account must be verified before withdrawals.');
        abort_unless(CoinBilling::isWoman($user), 422, 'Withdrawals are available for women members.');
        abort_if($this->hasPendingWithdrawal($user), 409, 'A withdrawal is already in progress.');

        $available = (float) CoinBilling::earningsPayload($user)['availableInr'];
        abort_if($available < CoinBilling::minWithdrawInr(), 422, 'Your available earnings are below the withdrawal minimum.');

        return $available;
    }

    /** Money payouts only — zero-amount verification rows do not reserve balance. */
    private function hasPendingWithdrawal(User $user): bool
    {
        return WithdrawalRequest::where('user_id', $user->id)
            ->whereIn('status', ['pending', 'approved', 'processing'])
            ->where('amount', '>', 0)
            ->exists();
    }

    private function hasPendingVerification(User $user): bool
    {
        return WithdrawalRequest::where('user_id', $user->id)
            ->whereNotNull('verification_video_path')
            ->where('status', 'pending')
            ->exists();
    }

    public function cancel(Request $request, int $id)
    {
        $user = $request->user();
        $row = DB::transaction(function () use ($user, $id) {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $row = WithdrawalRequest::where('user_id', $user->id)->lockForUpdate()->findOrFail($id);
            abort_unless($row->status === 'pending', 422, 'Only pending requests can be cancelled.');
            $row->update(['status' => 'cancelled', 'processed_at' => now()]);

            return $row;
        });

        $freshUser = $user->fresh();
        $payload = $this->withCurrentEarningRates(CoinBilling::earningsPayload($freshUser));
        $hasBank = CoinBilling::hasBankDetails($freshUser);
        $pendingExists = WithdrawalRequest::query()
            ->where('user_id', $freshUser->id)
            ->whereIn('status', ['pending', 'approved', 'processing'])
            ->exists();

        return response()->json([
            'message' => 'Withdrawal request cancelled.',
            'withdrawal' => $row->fresh()->toArraySummary(),
            'earnings' => $payload,
            'hasBank' => $hasBank,
            'canWithdraw' => CoinBilling::canRequestWithdraw($freshUser)
                && CoinBilling::payoutVerified($freshUser)
                && $payload['availableInr'] >= CoinBilling::minWithdrawInr()
                && ! $pendingExists,
        ]);
    }

    /**
     * Keep day chips + today's first transactions; full day lists load via /earnings/activity.
     *
     * @param  list<array<string, mixed>>  $days
     * @return list<array<string, mixed>>
     */
    private static function slimEarningsDays(array $days): array
    {
        $slim = [];
        foreach (array_slice($days, 0, 45) as $day) {
            $items = is_array($day['items'] ?? null) ? $day['items'] : [];
            $paid = array_values(array_filter($items, fn ($item) => (float) ($item['amount'] ?? 0) > 0));
            $isToday = ($day['label'] ?? '') === 'Today';
            $preview = $isToday ? array_slice($paid, 0, 8) : [];
            $slim[] = [
                ...$day,
                'items' => $preview,
                'hasMoreItems' => ((int) ($day['count'] ?? 0) > count($preview)) || (! $isToday && (int) ($day['count'] ?? 0) > 0),
            ];
        }

        return $slim;
    }

    private function withCurrentEarningRates(array $payload): array
    {
        $rates = CoinBilling::rates();
        $sharePct = (float) CoinBilling::revenueSplit()['womanSharePct'];
        $netInrPerCoin = (float) $rates['rupeesPerCoin'] * ($sharePct / 100);
        $voicePerSecond = (float) $rates['audioCoinsPerSec'] * $netInrPerCoin;
        $videoMaskPerSecond = (float) $rates['videoMaskCoinsPerSec'] * $netInrPerCoin;
        $videoOpenPerSecond = (float) $rates['videoOpenCoinsPerSec'] * $netInrPerCoin;

        $payload['earningRates'] = [
            'chatPerMessageInr' => CoinBilling::splitGross((float) $rates['messageCoins'] * (float) $rates['rupeesPerCoin'])['woman'],
            'voicePerSecondInr' => round($voicePerSecond, 4),
            'voicePerMinuteInr' => round($voicePerSecond * 60, 2),
            'videoMaskPerSecondInr' => round($videoMaskPerSecond, 4),
            'videoMaskPerMinuteInr' => round($videoMaskPerSecond * 60, 2),
            'videoOpenPerSecondInr' => round($videoOpenPerSecond, 4),
            'videoOpenPerMinuteInr' => round($videoOpenPerSecond * 60, 2),
        ];

        return $payload;
    }
}
