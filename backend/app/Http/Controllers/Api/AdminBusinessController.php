<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdminAccount;
use App\Models\CallSession;
use App\Models\CoinTransaction;
use App\Models\Message;
use App\Models\Report;
use App\Models\SupportTicket;
use App\Models\TalkPayment;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Support\CoinBilling;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class AdminBusinessController extends Controller
{
    private const EXPENSE_CATEGORIES = [
        'Hosting', 'Infrastructure', 'Calling services', 'Gateway fees', 'SMS and OTP',
        'Marketing', 'Software', 'Maintenance', 'Other',
    ];

    public function show(Request $request)
    {
        $today = now('Asia/Kolkata')->startOfDay();
        $date = $request->validate([
            'from' => 'nullable|required_with:to|date_format:Y-m-d',
            'to' => 'nullable|required_with:from|date_format:Y-m-d|after_or_equal:from',
            'page' => 'nullable|integer|min:1',
        ]);
        $from = $date['from'] ?? $today->copy()->startOfMonth()->toDateString();
        $to = $date['to'] ?? $today->toDateString();
        $payments = TalkPayment::query()->where('status', 'paid')->where('demo', false)->where('currency', 'INR');
        $period = function ($start, $end) use ($payments): array {
            // The paid transition updates this timestamp. Bank settlement is a separate event.
            $row = (clone $payments)->where('updated_at', '>=', $start)->where('updated_at', '<', $end)
                ->selectRaw('COUNT(*) as records, COALESCE(SUM(amount), 0) as amount')->first();

            return ['count' => (int) $row->records, 'inr' => (float) $row->amount];
        };
        $tomorrow = $today->copy()->addDay();
        $all = (clone $payments)->selectRaw('COUNT(*) as records, COALESCE(SUM(amount), 0) as amount')->first();
        $payouts = WithdrawalRequest::query()->selectRaw('status, COUNT(*) as records, SUM(amount) as amount')
            ->groupBy('status')->get()->keyBy('status')->map(fn ($row) => [
                'count' => (int) $row->records, 'inr' => (float) $row->amount,
            ]);
        $expenses = DB::table('admin_expenses')->whereBetween('incurred_on', [$from, $to]);
        $start = Carbon::parse($from, 'Asia/Kolkata')->tz(config('app.timezone'));
        $end = Carbon::parse($to, 'Asia/Kolkata')->addDay()->tz(config('app.timezone'));
        $calls = CallSession::query()->where('started_at', '>=', $today->copy()->tz(config('app.timezone')))
            ->where('started_at', '<', $tomorrow->copy()->tz(config('app.timezone')))
            ->selectRaw('kind, COUNT(*) as records, COALESCE(SUM(duration_seconds), 0) as seconds')
            ->groupBy('kind')->get()->keyBy('kind');
        $members = User::query()->where('registration_complete', true);
        $onlineMembers = (clone $members)->where('status', 'active')->currentlyOnline();
        $online = (clone $onlineMembers)->count();
        $busy = CallSession::query()->where('status', 'connected')->whereNull('ended_at')
            ->where('updated_at', '>=', now()->subMinutes(5))->get(['caller_id', 'callee_id'])
            ->flatMap(fn ($call) => [$call->caller_id, $call->callee_id])->filter()->unique()->values();
        $pendingVerifications = (clone $members)->where('gender', 'Woman')->where('verified', false)
            ->where('status', 'active')->count();
        $usage = CoinBilling::platformRevenueSummary();
        $trend = $this->collectionTrend($payments, $today);

        return response()->json([
            'payments' => [
                'today' => $period($today->copy()->tz(config('app.timezone')), $tomorrow->copy()->tz(config('app.timezone'))),
                'yesterday' => $period($today->copy()->subDay()->tz(config('app.timezone')), $today->copy()->tz(config('app.timezone'))),
                'month' => $period($today->copy()->startOfMonth()->tz(config('app.timezone')), $tomorrow->copy()->tz(config('app.timezone'))),
                'range' => $period($start, $end),
                'lifetime' => ['count' => (int) $all->records, 'inr' => (float) $all->amount],
            ],
            'payouts' => $payouts,
            'walletCoins' => (float) User::query()->sum('coins'),
            'spentCoins' => (float) Cache::remember('admin_business_spent_coins_v1', 60, function () {
                return -CoinTransaction::query()
                    ->whereIn('type', ['message', 'message_image', 'message_voice', 'audio', 'video_mask', 'video_open'])
                    ->where('amount', '<', 0)->sum('amount');
            }),
            'usageEstimates' => [
                'femaleEarningsInr' => $usage['womanPayoutInr'],
                'referralRewardsInr' => $usage['referralRewardsInr'] ?? 0,
                'commissionInr' => $usage['adminCommissionInr'],
                'availableBalanceInr' => $usage['availableBalanceInr'] ?? 0,
                'paidWithdrawInr' => $usage['paidWithdrawInr'] ?? 0,
                'pendingWithdrawInr' => $usage['pendingWithdrawInr'] ?? 0,
            ],
            'trend' => $trend,
            'expenses' => [
                'from' => $from, 'to' => $to, 'inr' => (float) (clone $expenses)->sum('amount_inr'),
                'records' => $expenses->orderByDesc('incurred_on')->orderByDesc('id')
                    ->select('id', 'incurred_on', 'category', 'description', 'amount_inr', 'repeats_monthly', 'series_id')
                    ->selectRaw('CASE WHEN receipt_path IS NULL THEN 0 ELSE 1 END AS has_receipt')->paginate(15),
                'categories' => self::EXPENSE_CATEGORIES,
                'canRecord' => AdminAccount::isSuperAdmin((string) $request->attributes->get('admin_email')),
                'recurring' => $this->recurringExpenses($today),
            ],
            'members' => [
                'registered' => (clone $members)->count(),
                'men' => (clone $members)->where('gender', 'Man')->count(),
                'women' => (clone $members)->where('gender', 'Woman')->count(),
                'online' => $online,
                'interacting' => $busy->count(),
                'available' => (clone $onlineMembers)->whereNotIn('id', $busy)->count(),
                'active' => (clone $members)->where('status', 'active')->count(),
                'verified' => (clone $members)->where('verified', true)->count(),
                'unverified' => (clone $members)->where('verified', false)->count(),
                'suspended' => (clone $members)->where('status', 'suspended')->count(),
                'newAccountsToday' => User::query()->where('created_at', '>=', $today->copy()->tz(config('app.timezone')))
                    ->where('created_at', '<', $tomorrow->copy()->tz(config('app.timezone')))->count(),
            ],
            'activity' => [
                'audioToday' => (int) ($calls->get('audio')->records ?? 0),
                'videoToday' => (int) ($calls->get('video')->records ?? 0),
                'callSecondsToday' => (int) $calls->sum('seconds'),
                'messagesToday' => Message::query()->where('created_at', '>=', $today->copy()->tz(config('app.timezone')))
                    ->where('created_at', '<', $tomorrow->copy()->tz(config('app.timezone')))->count(),
            ],
            'latestPayouts' => WithdrawalRequest::query()->latest('id')->limit(5)
                ->get(['id', 'status', 'amount', 'created_at']),
            'latestPayments' => (clone $payments)->latest('updated_at')->limit(5)
                ->get(['id', 'user_id', 'amount', 'updated_at']),
            'latestFailedPayments' => TalkPayment::query()->where('status', 'failed')->where('demo', false)
                ->latest('updated_at')->limit(5)->get(['id', 'user_id', 'amount', 'currency', 'updated_at']),
            'latestMembers' => User::query()->latest('id')->limit(5)
                ->get(['id', 'display_name', 'name', 'created_at']),
            'attention' => [
                'verifications' => $pendingVerifications,
                'withdrawals' => (int) ($payouts->get('pending')['count'] ?? 0),
                'failedWithdrawals' => (int) ($payouts->get('failed')['count'] ?? 0),
                'failedPayments' => TalkPayment::query()->where('status', 'failed')->where('demo', false)->count(),
                'reports' => Report::query()->whereIn('status', ['new', 'investigating'])->count(),
                'support' => SupportTicket::query()->whereIn('status', ['open', 'in_progress', 'awaiting_user'])->count(),
            ],
        ]);
    }

    private function recurringExpenses(Carbon $today)
    {
        return DB::table('admin_expenses as expense')->whereNotNull('series_id')->where('repeats_monthly', true)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('admin_expenses as later')
                ->whereColumn('later.series_id', 'expense.series_id')->whereColumn('later.incurred_on', '>', 'expense.incurred_on'))
            ->orderBy('incurred_on')->limit(100)->get(['series_id', 'incurred_on', 'category', 'description', 'amount_inr'])
            ->map(function ($entry) use ($today) {
                $due = Carbon::parse($entry->incurred_on, 'Asia/Kolkata')->addMonthNoOverflow();
                $entry->nextDue = $due->toDateString();
                $entry->due = $due->lte($today);

                return $entry;
            });
    }

    private function collectionTrend($payments, Carbon $today): array
    {
        $firstDay = $today->copy()->subDays(6);
        $payments = (clone $payments)->where('updated_at', '>=', $firstDay->copy()->tz(config('app.timezone')))
            ->where('updated_at', '<', $today->copy()->addDay()->tz(config('app.timezone')));
        $days = [];
        for ($index = 0; $index < 7; $index++) {
            $day = $firstDay->copy()->addDays($index);
            $days[$index] = $day->toDateString();
            $payments->selectRaw("COALESCE(SUM(CASE WHEN updated_at >= ? AND updated_at < ? THEN amount ELSE 0 END), 0) AS day_$index",
                [$day->copy()->tz(config('app.timezone')), $day->copy()->addDay()->tz(config('app.timezone'))]);
        }
        $collections = $payments->first();
        $expenses = DB::table('admin_expenses')->whereBetween('incurred_on', [$days[0], $days[6]])
            ->selectRaw('incurred_on, SUM(amount_inr) as amount')->groupBy('incurred_on')->pluck('amount', 'incurred_on');

        return array_map(fn ($index, $date) => [
            'date' => $date, 'collectionsInr' => (float) $collections->{"day_$index"},
            'expensesInr' => (float) ($expenses[$date] ?? 0),
        ], array_keys($days), $days);
    }

    public function recordExpense(Request $request)
    {
        $actor = $this->owner($request);
        $data = $request->validate([
            'request_id' => 'required|uuid',
            'incurred_on' => 'required|date_format:Y-m-d|before_or_equal:'.now('Asia/Kolkata')->toDateString(),
            'category' => ['required', Rule::in(self::EXPENSE_CATEGORIES)],
            'description' => 'required|string|max:255',
            'amount_inr' => 'required|numeric|min:0.01|max:999999999999.99|decimal:0,2',
            'repeats_monthly' => 'sometimes|boolean',
            'series_id' => 'nullable|uuid|exists:admin_expenses,series_id',
        ]);
        $data['repeats_monthly'] = (bool) ($data['repeats_monthly'] ?? false);
        $data['series_id'] = $data['series_id'] ?? ($data['repeats_monthly'] ? $data['request_id'] : null);
        $created = DB::table('admin_expenses')->insertOrIgnore([
            ...$data, 'recorded_by' => $actor, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $row = DB::table('admin_expenses')->where('request_id', $data['request_id'])->first();
        abort_unless($row && $row->recorded_by === $actor && $row->category === $data['category']
            && $row->description === $data['description'] && $row->incurred_on === $data['incurred_on']
            && $row->series_id === $data['series_id'] && (bool) $row->repeats_monthly === $data['repeats_monthly']
            && (float) $row->amount_inr === (float) $data['amount_inr'], 409, 'That expense request or recurring expense date has already been recorded.');

        return response()->json(['id' => $row->id], $created ? 201 : 200);
    }

    public function uploadReceipt(Request $request, int $id)
    {
        $this->owner($request);
        $file = $request->validate(['receipt' => 'required|file|mimetypes:application/pdf,image/jpeg,image/png|max:5120'])['receipt'];
        $hash = hash_file('sha256', $file->getRealPath());
        DB::transaction(function () use ($file, $id, $hash) {
            $expense = DB::table('admin_expenses')->where('id', $id)->lockForUpdate()->first();
            abort_unless($expense, 404);
            if ($expense->receipt_path) {
                abort_unless($expense->receipt_sha256 === $hash, 409, 'This expense already has a different receipt.');

                return;
            }
            $extension = match ($file->getMimeType()) {
                'application/pdf' => 'pdf',
                'image/png' => 'png',
                'image/jpeg' => 'jpg',
            };
            $path = 'admin-expense-receipts/'.$id.'/'.$hash.'.'.$extension;
            abort_unless(Storage::disk('local')->putFileAs(dirname($path), $file, basename($path)), 500, 'Receipt could not be stored.');
            try {
                DB::table('admin_expenses')->where('id', $id)->update(['receipt_path' => $path, 'receipt_sha256' => $hash]);
            } catch (\Throwable $error) {
                Storage::disk('local')->delete($path);
                throw $error;
            }
        });

        return response()->noContent();
    }

    public function downloadReceipt(Request $request, int $id)
    {
        $this->owner($request);
        $path = DB::table('admin_expenses')->where('id', $id)->value('receipt_path');
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->download($path, 'ixoya-expense-'.$id.'.'.pathinfo($path, PATHINFO_EXTENSION), [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function owner(Request $request): string
    {
        $actor = (string) $request->attributes->get('admin_email');
        abort_unless(AdminAccount::isSuperAdmin($actor), 403, 'Only the owner can manage expense records.');

        return $actor;
    }
}
