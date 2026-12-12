<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

final class WalletFinance
{
    public const TZ = 'Asia/Kolkata';

    public static function range(array $filters = []): ?array
    {
        $today = CarbonImmutable::now(self::TZ)->startOfDay();
        return match ($filters['period'] ?? 'today') {
            'all' => null,
            'yesterday' => [$today->subDay(), $today],
            'week' => [$today->subDays(6), $today->addDay()],
            'month30' => [$today->subDays(29), $today->addDay()],
            'this_month' => [$today->startOfMonth(), $today->addDay()],
            'last_month' => [$today->subMonthNoOverflow()->startOfMonth(), $today->startOfMonth()],
            'custom' => [
                CarbonImmutable::parse($filters['from'], self::TZ)->startOfDay(),
                CarbonImmutable::parse($filters['to'], self::TZ)->startOfDay()->addDay(),
            ],
            default => [$today, $today->addDay()],
        };
    }

    public static function within(Builder $query, string $column, ?array $range): Builder
    {
        if ($range) {
            $zone = config('app.timezone');
            $query->where($column, '>=', $range[0]->tz($zone)->toDateTimeString())
                ->where($column, '<', $range[1]->tz($zone)->toDateTimeString());
        }
        return $query;
    }

    public static function ist(?string $date): ?string
    {
        return $date ? CarbonImmutable::parse($date, config('app.timezone'))->tz(self::TZ)->toIso8601String() : null;
    }

    private static function json(string $key): string
    {
        return DB::connection()->getQueryGrammar()->wrap($key);
    }

    public static function amount(): string
    {
        $price = self::json('p.meta->priceInr');
        return "COALESCE(CAST(NULLIF($price, 'null') AS DECIMAL(14,2)), p.amount)";
    }

    public static function refunds(): string
    {
        $field = self::json('p.meta->finance_gateway->refundedPaise');
        return "COALESCE(CAST(NULLIF($field, 'null') AS DECIMAL(16,0)), 0)";
    }

    public static function credit(Builder $query): Builder
    {
        return $query->selectRaw('1')->from('coin_transactions as credits')
            ->where('credits.reference_type', 'talk_payment')
            ->whereColumn('credits.reference_id', 'p.id')->whereColumn('credits.user_id', 'p.user_id')
            ->where('credits.type', 'purchase')->where('credits.amount', '>', 0);
    }

    public static function payments(): Builder
    {
        return DB::table('talk_payments as p')->where('p.demo', false)->where('p.currency', 'INR')
            ->where(fn ($q) => $q->where('p.meta->type', 'coin_purchase')->orWhereExists(self::credit(...)));
    }

    public static function spending(string $alias = 't'): Builder
    {
        return DB::table("coin_transactions as $alias")->where("$alias.amount", '<', 0)
            ->whereNotIn("$alias.type", ['adjust', 'refund', 'refund_reversal', 'chargeback', 'bonus_reversal', 'reversal']);
    }

    private static function withRecipients(Builder $query): Builder
    {
        $earner = self::json('t.meta->earnerId');
        $peer = "COALESCE(NULLIF(CAST(NULLIF($earner, 'null') AS DECIMAL(20,0)), 0), CASE
              WHEN cs.caller_id = t.user_id THEN cs.callee_id WHEN cs.callee_id = t.user_id THEN cs.caller_id
              WHEN c.user_one_id = t.user_id THEN c.user_two_id WHEN c.user_two_id = t.user_id THEN c.user_one_id END)";
        return $query->leftJoin('call_sessions as cs', fn ($join) => $join->on('cs.id', '=', 't.reference_id')->where('t.reference_type', 'call_session'))
            ->leftJoin('messages as m', fn ($join) => $join->on('m.id', '=', 't.reference_id')->where('t.reference_type', 'message'))
            ->leftJoin('conversations as c', 'c.id', '=', 'm.conversation_id')
            ->leftJoin('users as peer', fn ($join) => $join->on('peer.id', '=', DB::raw($peer)));
    }

    public static function earningParts(float $amount, string $type, ?string $gender, array $meta): ?array
    {
        if ($amount >= 0 || $gender !== 'Woman' || ! in_array($type, ['message', 'message_image', 'message_voice', 'audio', 'video_open', 'video_mask'], true)) {
            return null;
        }
        $policy = is_array($meta['billingPolicy'] ?? null) ? $meta['billingPolicy'] : null;
        $rate = (float) ($policy['rupeesPerCoin'] ?? CoinBilling::rates()['rupeesPerCoin']);
        return CoinBilling::splitGross(-$amount * $rate, $policy);
    }

    public static function total(Builder $payments): float
    {
        return (float) $payments->selectRaw('COALESCE(SUM('.self::amount().'),0) AS value')->first()->value;
    }

    public static function search(Builder $query, string $text, string $alias): void
    {
        $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $text).'%';
        foreach (['name', 'display_name', 'email', 'phone'] as $field) {
            $query->orWhereRaw("$alias.$field LIKE ? ESCAPE '!'", [$pattern]);
        }
        if (ctype_digit($text)) {
            $query->orWhere("$alias.id", (int) $text);
        }
    }

    public static function report(string $tab, array $data): Builder
    {
        $range = self::range($data);
        $sort = $data['sort'] ?? 'latest';
        $direction = $sort === 'oldest' ? 'asc' : 'desc';
        if ($tab === 'wallets') {
            $query = DB::table('users as u')->select('u.id', 'u.display_name', 'u.name', 'u.email', 'u.phone', 'u.phone_code', 'u.status', 'u.coins')
                ->selectSub(self::within(self::spending('s')->whereColumn('s.user_id', 'u.id'), 's.created_at', $range)
                    ->selectRaw('COALESCE(SUM(-s.amount),0)'), 'period_spending');
            self::filterUser($query, $data, 'u', 'u.id');
            return $query->orderByDesc($sort === 'spending' ? 'period_spending' : 'u.coins')->orderByDesc('u.id');
        }
        if (in_array($tab, ['spending', 'ledger'], true)) {
            $random = DB::table('talk_usages as random_usage')->selectRaw('1')->whereColumn('random_usage.call_session_id', 'cs.id')
                ->where('random_usage.meta->randomMatch', true);
            $query = self::withRecipients($tab === 'spending' ? self::spending() : DB::table('coin_transactions as t'))
                ->leftJoin('users as u', 'u.id', '=', 't.user_id')
                ->select('t.*', 'u.name', 'u.display_name', 'u.email', 'peer.id as recipient_id', 'peer.gender as recipient_gender',
                    'peer.name as recipient_name', 'peer.display_name as recipient_display_name', 'cs.status as call_status')
                ->selectSub((clone $random)->limit(1), 'random_match');
            self::filterUser($query, $data, 'u', 't.user_id');
            if (($data['category'] ?? null) === 'random') $query->whereExists($random);
            elseif (! empty($data['category'])) $query->where('t.type', $data['category']);
            if (! empty($data['recipient'])) {
                $query->whereNotNull('peer.id')->where(fn ($q) => self::search($q, trim($data['recipient']), 'peer'));
            }
            self::within($query, 't.created_at', $range);
            if (in_array($sort, ['highest', 'lowest'], true)) $query->orderByRaw('ABS(t.amount) '.($sort === 'highest' ? 'DESC' : 'ASC'));
            return $query->orderBy('t.created_at', $direction)->orderBy('t.id', $direction);
        }

        $amount = self::amount();
        $refund = self::refunds();
        $query = self::payments()->leftJoin('users as u', 'u.id', '=', 'p.user_id')
            ->select('p.*', 'u.name', 'u.display_name', 'u.email', 'u.phone', 'u.phone_code', 'u.coins')
            ->selectRaw("$amount AS actual_amount")
            ->selectSub(self::credit(DB::query())->limit(1), 'credited')
            ->selectSub(self::spending('s')->selectRaw('COALESCE(SUM(-s.amount),0)')->whereColumn('s.user_id', 'p.user_id'), 'lifetime_spending')
            ->selectSub(self::within(self::spending('st')->selectRaw('COALESCE(SUM(-st.amount),0)')
                ->whereColumn('st.user_id', 'p.user_id'), 'st.created_at', self::range()), 'today_spending')
            ->selectSub(DB::table('coin_transactions as last_tx')->selectRaw('MAX(last_tx.created_at)')->whereColumn('last_tx.user_id', 'p.user_id'), 'last_transaction');
        self::within($query, 'p.created_at', $range);
        if ($tab === 'refunds') {
            $query->where(fn ($q) => $q->whereIn('p.status', ['refunded', 'partially_refunded', 'refund_pending'])->orWhereRaw("$refund > 0"));
        } elseif ($tab === 'reconciliation') {
            $query->where(fn ($q) => $q->whereIn('p.status', ['pending', 'processing', 'failed', 'refund_pending'])
                ->orWhere(fn ($paid) => $paid->where('p.status', 'paid')->whereNotExists(self::credit(...)))
                ->orWhere(fn ($refunded) => $refunded->whereRaw("$refund > 0")
                    ->whereExists(self::credit(...))
                    ->whereNotExists(fn ($reversed) => $reversed->selectRaw('1')->from('coin_transactions as reversal')
                        ->whereColumn('reversal.reference_id', 'p.id')->whereColumn('reversal.user_id', 'p.user_id')
                        ->where('reversal.reference_type', 'talk_payment')->whereIn('reversal.type', ['refund', 'refund_reversal']))));
        }
        if (! empty($data['status'])) {
            $status = $data['status'];
            match ($status) {
                'refunded' => $query->where(fn ($q) => $q->where('p.status', 'refunded')->orWhereRaw("$refund > 0 AND $refund >= $amount * 100")),
                'partially_refunded' => $query->where(fn ($q) => $q->where('p.status', 'partially_refunded')->orWhereRaw("$refund > 0 AND $refund < $amount * 100")),
                'paid' => $query->where('p.status', 'paid')->whereRaw("$refund = 0"),
                'cancelled' => $query->whereIn('p.status', ['cancelled', 'canceled']),
                default => $query->where('p.status', $status),
            };
        }
        if (! empty($data['user_id'])) $query->where('p.user_id', $data['user_id']);
        if (! empty($data['provider'])) $query->where('p.meta->provider', $data['provider']);
        if (! empty($data['method'])) $query->where('p.meta->finance_gateway->method', $data['method']);
        if (($data['credit'] ?? '') === 'credited') $query->whereExists(self::credit(...));
        if (($data['credit'] ?? '') === 'not_credited') $query->whereNotExists(self::credit(...));
        if (isset($data['min'])) $query->whereRaw("$amount >= ?", [$data['min']]);
        if (isset($data['max'])) $query->whereRaw("$amount <= ?", [$data['max']]);
        if (! empty($data['q'])) {
            $text = trim($data['q']);
            $query->where(function ($q) use ($text) {
                self::search($q, $text, 'u');
                if (ctype_digit($text)) $q->orWhere('p.id', (int) $text);
                foreach (['razorpay->payment_id', 'razorpay->order_id', 'finance_gateway->payment_id', 'cashfree->order_id', 'cashfree_webhook->cf_payment_id'] as $key) {
                    $q->orWhere("p.meta->$key", $text);
                }
            });
        }
        match ($sort) {
            'highest' => $query->orderByRaw("$amount DESC"),
            'lowest' => $query->orderByRaw("$amount ASC"),
            'spending' => $query->orderByDesc('lifetime_spending'),
            'balance' => $query->orderByDesc('u.coins'),
            default => null,
        };
        return $query->orderBy('p.created_at', $direction)->orderBy('p.id', $direction);
    }

    private static function filterUser(Builder $query, array $data, string $alias, string $id): void
    {
        if (! empty($data['user_id'])) $query->where($id, $data['user_id']);
        if (! empty($data['q'])) $query->where(fn ($q) => self::search($q, trim($data['q']), $alias));
    }

    public static function overview(?array $range, bool $summaryOnly = false): array
    {
        $today = self::range();
        $paid = self::payments()->where('p.status', 'paid');
        $paidToday = self::within(clone $paid, 'p.updated_at', $today);
        $selected = self::within(self::payments(), 'p.created_at', $range);
        $spending = self::within(self::spending(), 't.created_at', $range);
        $amount = self::amount();
        $refund = self::refunds();
        $statuses = (clone $selected)->selectRaw("p.status AS status, COUNT(*) AS count, SUM($amount) AS amount")->groupBy('p.status')->get();
        $earn = self::earnings($today);
        $summary = [
            'todayRecharge' => self::total(clone $paidToday), 'todaySuccessCount' => $paidToday->count(),
            'todaySpending' => -(float) self::within(self::spending(), 't.created_at', $today)->sum('t.amount'),
            'walletBalance' => (float) Cache::remember('admin_recharge_wallet_balance', 30, fn () => DB::table('users')->sum('coins')),
            'todayEarningsEstimate' => $earn['earnings'], 'todayCommissionEstimate' => $earn['commission'],
            'pendingAmount' => (float) $statuses->whereIn('status', ['pending', 'processing'])->sum('amount'),
            'failedAmount' => (float) $statuses->where('status', 'failed')->sum('amount'),
            'refundAmount' => (float) (clone $selected)->selectRaw("SUM($refund) AS value")->first()->value / 100,
            'lifetimeRecharge' => self::total(clone $paid),
        ];
        if ($summaryOnly) return $summary;

        $top = (clone $selected)->where('p.status', 'paid')->join('users as u', 'u.id', '=', 'p.user_id')
            ->selectRaw("u.id, COALESCE(u.display_name,u.name) AS name, COUNT(*) AS count, SUM($amount) AS amount")
            ->groupBy('u.id', 'u.display_name', 'u.name');
        $end = $range[1] ?? $today[1];
        $start = ($range[0] ?? $end->subDays(30))->max($end->subDays(31));
        $trend = [];
        $months = [];
        $monthStart = ($range[0] ?? $end->subMonthsNoOverflow(11)->startOfMonth())->max($end->subMonthsNoOverflow(11)->startOfMonth());
        for ($month = $monthStart->startOfMonth(); $month < $end; $month = $month->addMonth()) {
            $months[$month->format('Y-m')] = ['date' => $month->format('Y-m'), 'recharge' => 0, 'spending' => 0, 'refund' => 0];
        }
        for ($day = $start; $day < $end; $day = $day->addDay()) {
            $trend[$day->toDateString()] = ['date' => $day->toDateString(), 'recharge' => 0, 'spending' => 0, 'refund' => 0];
        }
        $zone = config('app.timezone');
        $offset = (new CarbonImmutable('now', self::TZ))->offset - (new CarbonImmutable('now', $zone))->offset;
        foreach ([
            [clone $paid, 'p.updated_at', $amount, 'recharge', 1],
            [self::spending(), 't.created_at', '-t.amount', 'spending', 1],
            [self::payments(), 'p.created_at', $refund, 'refund', 100],
        ] as [$query, $date, $value, $key, $scale]) {
            $bucket = DB::connection()->getDriverName() === 'sqlite'
                ? "DATE($date, '$offset seconds')" : "DATE(DATE_ADD($date, INTERVAL $offset SECOND))";
            foreach (self::within(clone $query, $date, [$start, $end])
                ->selectRaw("$bucket AS day, COALESCE(SUM($value),0) AS total")->groupByRaw($bucket)->get() as $row) {
                if (isset($trend[$row->day])) $trend[$row->day][$key] = (float) $row->total / $scale;
            }
            $monthBucket = "SUBSTR($bucket, 1, 7)";
            foreach (self::within($query, $date, [$monthStart, $end])
                ->selectRaw("$monthBucket AS month, COALESCE(SUM($value),0) AS total")->groupByRaw($monthBucket)->get() as $row) {
                if (isset($months[$row->month])) $months[$row->month][$key] = (float) $row->total / $scale;
            }
        }
        $fee = self::json('p.meta->finance_gateway->feePaise');
        return $summary + [
            'rangeEarnings' => self::earnings($range),
            'gatewayFees' => (clone $selected)->selectRaw("SUM(CAST(NULLIF($fee, 'null') AS DECIMAL(16,0))) AS value")->first()->value,
            'statuses' => $statuses,
            'trend' => array_values($trend), 'monthlyTrend' => array_values($months),
            'categories' => (clone $spending)->selectRaw('t.type AS name, COUNT(*) AS count, SUM(-t.amount) AS amount')->groupBy('t.type')->orderByDesc('amount')->get(),
            'topRecharge' => (clone $top)->orderByDesc('amount')->limit(5)->get(),
            'frequentRecharge' => (clone $top)->orderByDesc('count')->orderByDesc('amount')->limit(5)->get(),
            'topSpending' => $spending->join('users as u', 'u.id', '=', 't.user_id')
                ->selectRaw('u.id, COALESCE(u.display_name,u.name) AS name, SUM(-t.amount) AS amount')
                ->groupBy('u.id', 'u.display_name', 'u.name')->orderByDesc('amount')->limit(5)->get(),
            'topBalances' => DB::table('users')->selectRaw('id, COALESCE(display_name,name) AS name, coins AS amount')->orderByDesc('coins')->limit(5)->get(),
        ];
    }

    private static function earnings(?array $range): array
    {
        $key = 'wallet_finance_earnings:'.($range ? implode(':', array_map(fn ($date) => $date->toDateString(), $range)) : 'all');
        return Cache::remember($key, 60, function () use ($range) {
            $earnings = $commission = 0;
            $query = self::within(self::withRecipients(self::spending()), 't.created_at', $range)
                ->where('peer.gender', 'Woman')->select('t.id', 't.amount', 't.type', 't.meta', 'peer.gender');
            $query->chunkById(300, function ($rows) use (&$earnings, &$commission) {
                foreach ($rows as $row) {
                    $parts = self::earningParts((float) $row->amount, $row->type, $row->gender, json_decode($row->meta ?? '{}', true) ?: []);
                    $earnings += (int) round(($parts['woman'] ?? 0) * 100);
                    $commission += (int) round(($parts['admin'] ?? 0) * 100);
                }
            }, 't.id', 'id');
            return ['earnings' => $earnings / 100, 'commission' => $commission / 100];
        });
    }
}
