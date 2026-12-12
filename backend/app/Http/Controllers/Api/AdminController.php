<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdminAccount;
use App\Models\AppSetting;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\PopupNotification;
use App\Models\Report;
use App\Models\TalkPayment;
use App\Models\User;
use App\Models\Verification;
use App\Models\WithdrawalRequest;
use App\Services\BankVerificationService;
use App\Services\GenderVerificationService;
use App\Services\RazorpayService;
use App\Support\AdminSession;
use App\Support\ChatPrivacy;
use App\Support\CoinBilling;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Throwable;

class AdminController extends Controller
{
    public function me(Request $request)
    {
        $email = (string) $request->attributes->get('admin_email');
        abort_if($email === '', 401, 'Sign in with your admin password.');

        return response()->json(['admin' => AdminAccount::identity($email)])
            ->header('Cache-Control', 'private, no-store');
    }

    public function logout(Request $request)
    {
        AdminSession::revoke((string) $request->header('X-Admin-Key'));

        return response()->noContent();
    }

    public function adminAccounts(Request $request)
    {
        $this->requireSuperAdmin($request);

        return response()->json([
            'accounts' => AdminAccount::query()->where('is_owner', false)->where('email', '!=', AdminAccount::superAdminEmail())->orderBy('email')->pluck('email'),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function storeAdminAccount(Request $request)
    {
        $this->requireSuperAdmin($request);
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'password' => ['required', ...AdminAccount::passwordRules()],
        ]);
        $email = $this->additionalAdminEmail($data['email']);

        try {
            (new AdminAccount(['email' => $email]))
                ->forceFill(['password' => Hash::make($data['password'])])->save();
        } catch (UniqueConstraintViolationException) {
            abort(422, 'This email already has admin access.');
        }

        return response()->json(['email' => $email, 'message' => 'Admin added.'], 201);
    }

    public function updateAdminAccount(Request $request)
    {
        $this->requireSuperAdmin($request);
        $data = $request->validate([
            'currentEmail' => 'required|email|max:255',
            'email' => 'required|email|max:255',
            'password' => ['nullable', ...AdminAccount::passwordRules()],
        ]);
        $currentEmail = $this->additionalAdminEmail($data['currentEmail']);
        $email = $this->additionalAdminEmail($data['email']);

        try {
            DB::transaction(function () use ($currentEmail, $email, $data): void {
                $account = AdminAccount::where('email', $currentEmail)->where('is_owner', false)
                    ->lockForUpdate()->firstOrFail();
                $account->email = $email;
                if (isset($data['password'])) {
                    $account->password = Hash::make($data['password']);
                }
                if ($account->isDirty(['email', 'password'])) {
                    $account->save();
                    DB::table('admin_password_reset_tokens')->whereIn('email', [$currentEmail, $email])->delete();
                }
            });
        } catch (UniqueConstraintViolationException) {
            abort(422, 'This email already has admin access.');
        }

        return response()->json(['email' => $email, 'message' => 'Admin credentials updated.']);
    }

    private function additionalAdminEmail(string $email): string
    {
        $email = strtolower(trim($email));
        abort_if(AdminAccount::isSuperAdmin($email), 422, 'This email belongs to the super admin.');

        return $email;
    }

    private function requireSuperAdmin(Request $request): void
    {
        abort_unless(AdminAccount::isSuperAdmin((string) $request->attributes->get('admin_email')), 403,
            'Sign in as the super admin to manage admin accounts.');
    }

    public function stats(Request $request)
    {
        $light = filter_var($request->query('light', false), FILTER_VALIDATE_BOOLEAN);
        $cacheKey = $light ? 'admin_stats_light_v3' : 'admin_stats_full_v3';
        $ttl = $light ? 12 : 15;

        $payload = Cache::remember($cacheKey, $ttl, function () use ($light) {
            return $this->buildAdminStats($light);
        });

        $payload['urgentChildSafety'] = Report::urgentOpenCount();

        return response()->json($payload);
    }

    private function buildAdminStats(bool $light = false)
    {
        // Sweep at most once a minute so dashboard polls stay cheap.
        if (Cache::add('admin_sweep_online_lock', 1, 60)) {
            User::sweepStaleOnline();
        }

        $onlineCutoff = now()->subSeconds(User::ONLINE_TTL_SECONDS)->toDateTimeString();
        $weekAgo = now()->subDays(7)->toDateTimeString();

        // One aggregate pass instead of a dozen COUNT(*) queries.
        $agg = User::query()
            ->selectRaw(
                'COUNT(*) as members,
                 SUM(CASE WHEN registration_complete = 1 THEN 1 ELSE 0 END) as registered,
                 SUM(CASE WHEN last_seen_at IS NOT NULL AND last_seen_at >= ? THEN 1 ELSE 0 END) as online,
                 SUM(CASE WHEN selfie_status IN (?, ?) OR (registration_complete = 1 AND verified = 0 AND COALESCE(selfie_status, "") != ?) THEN 1 ELSE 0 END) as pending_verification,
                 SUM(CASE WHEN LOWER(COALESCE(status, "")) = ? THEN 1 ELSE 0 END) as blocked,
                 SUM(CASE WHEN verified = 1 OR selfie_status = ? THEN 1 ELSE 0 END) as verified_count,
                 SUM(CASE WHEN (verified = 1 OR selfie_status = ?) AND (LOWER(COALESCE(status, "")) = ? OR status IS NULL) THEN 1 ELSE 0 END) as active_members,
                 SUM(CASE WHEN earning_joined = 1 THEN 1 ELSE 0 END) as earning,
                 SUM(CASE WHEN gender = ? THEN 1 ELSE 0 END) as women,
                 SUM(CASE WHEN gender = ? THEN 1 ELSE 0 END) as men,
                 SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) as new_this_week,
                 SUM(CASE WHEN created_at < ? THEN 1 ELSE 0 END) as members_prev,
                 COALESCE(SUM(coins), 0) as total_coins',
                [
                    $onlineCutoff,
                    'Pending review',
                    'Action required',
                    'Not required',
                    'suspended',
                    'Verified',
                    'Verified',
                    'active',
                    'Woman',
                    'Man',
                    $weekAgo,
                    $weekAgo,
                ]
            )
            ->first();

        $members = (int) ($agg->members ?? 0);
        $registered = (int) ($agg->registered ?? 0);
        $online = (int) ($agg->online ?? 0);
        $pendingVerification = (int) ($agg->pending_verification ?? 0);
        $blocked = (int) ($agg->blocked ?? 0);
        $verifiedCount = (int) ($agg->verified_count ?? 0);
        $activeMembers = (int) ($agg->active_members ?? 0);
        $earning = (int) ($agg->earning ?? 0);
        $women = (int) ($agg->women ?? 0);
        $men = (int) ($agg->men ?? 0);
        $newThisWeek = (int) ($agg->new_this_week ?? 0);
        $membersPrev = (int) ($agg->members_prev ?? 0);
        $membersTrendPct = $membersPrev > 0
            ? round(($newThisWeek / $membersPrev) * 100, 1)
            : ($newThisWeek > 0 ? 100 : 0);

        $wdAgg = WithdrawalRequest::query()
            ->selectRaw(
                "SUM(CASE WHEN status IN ('pending', 'approved', 'processing') THEN 1 ELSE 0 END) as pending_count,
                 SUM(CASE WHEN status IN ('pending', 'approved', 'processing') THEN amount ELSE 0 END) as pending_inr,
                 SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) as paid_count,
                 SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END) as paid_inr"
            )
            ->first();
        $pendingWithdrawals = (int) ($wdAgg->pending_count ?? 0);
        $pendingWithdrawInr = round((float) ($wdAgg->pending_inr ?? 0), 2);
        $paidWithdrawals = (int) ($wdAgg->paid_count ?? 0);
        $paidWithdrawInr = round((float) ($wdAgg->paid_inr ?? 0), 2);

        $rates = CoinBilling::rates();
        $revenue = CoinBilling::platformRevenueSummary();
        // Keep withdrawal figures fresh even when revenue summary is cached.
        $revenue['pendingWithdrawInr'] = $pendingWithdrawInr;
        $revenue['paidWithdrawInr'] = $paidWithdrawInr;
        $revenue['adminEarningInr'] = $revenue['adminEarningInr']
            ?? $revenue['adminCommissionInr']
            ?? 0;
        $revenue['availableBalanceInr'] = max(0, round(
            (float) ($revenue['womanPayoutInr'] ?? 0) - $paidWithdrawInr - $pendingWithdrawInr,
            2,
        ));

        $dbOk = true;
        try {
            DB::connection()->getPdo();
        } catch (Throwable $e) {
            $dbOk = false;
        }

        $rpc = (float) ($rates['rupeesPerCoin'] ?? $rates['coinPriceInr'] ?? 1);
        $totalCoins = round((float) ($agg->total_coins ?? 0), 2);
        $walletBalanceInr = round($totalCoins * $rpc, 2);

        $weekly = [];
        $activity = [];
        $recentPayments = [];
        $topEarners = [
            'chat' => [],
            'audio' => [],
            'videoMask' => [],
            'videoOpen' => [],
        ];

        if (! $light) {
            for ($i = 6; $i >= 0; $i--) {
                $day = now()->subDays($i)->startOfDay();
                $end = (clone $day)->endOfDay();
                $dayUsers = User::query()->whereBetween('created_at', [$day, $end])->count();
                $dayMessages = Message::query()->whereBetween('created_at', [$day, $end])->count();
                $dayPaid = round((float) WithdrawalRequest::query()
                    ->where('status', 'paid')
                    ->whereBetween('updated_at', [$day, $end])
                    ->sum('amount'), 2);
                $weekly[] = [
                    'label' => $day->format('D'),
                    'date' => $day->toDateString(),
                    'users' => $dayUsers,
                    'messages' => $dayMessages,
                    'earnings' => $dayPaid,
                ];
            }

            foreach (User::query()->orderByDesc('id')->limit(6)->get(['id', 'name', 'email', 'created_at']) as $u) {
                $activity[] = [
                    'id' => 'user-'.$u->id,
                    'type' => 'user',
                    'title' => 'New member registered',
                    'detail' => $u->name ?: $u->email,
                    'at' => optional($u->created_at)?->toIso8601String(),
                    'time' => optional($u->created_at)?->diffForHumans(),
                    'href' => '/admin/members/'.$u->id,
                ];
            }
            foreach (
                WithdrawalRequest::query()
                    ->with('user:id,name,email')
                    ->orderByDesc('id')
                    ->limit(6)
                    ->get() as $w
            ) {
                $activity[] = [
                    'id' => 'wd-'.$w->id,
                    'type' => $w->status === 'pending' ? 'withdrawal' : 'payment',
                    'title' => $w->status === 'pending' ? 'Withdrawal request' : 'Payout '.$w->status,
                    'detail' => trim(($w->user->name ?? 'Member').' · ₹'.number_format((float) $w->amount, 2)),
                    'at' => optional($w->created_at)?->toIso8601String(),
                    'time' => optional($w->created_at)?->diffForHumans(),
                    'href' => '/admin/withdrawals?tab=withdrawals',
                ];
            }
            foreach (Message::query()->orderByDesc('id')->limit(4)->get(['id', 'conversation_id', 'body', 'created_at']) as $m) {
                $text = trim((string) ($m->body ?? ''));
                if ($text === '') {
                    $text = 'New message';
                }
                $activity[] = [
                    'id' => 'msg-'.$m->id,
                    'type' => 'message',
                    'title' => 'New message received',
                    'detail' => mb_strlen($text) > 48 ? mb_substr($text, 0, 48).'…' : $text,
                    'at' => optional($m->created_at)?->toIso8601String(),
                    'time' => optional($m->created_at)?->diffForHumans(),
                    'href' => '/admin/members',
                ];
            }

            foreach (
                TalkPayment::query()
                    ->with(['user:id,name,display_name,email'])
                    ->where('status', 'paid')
                    ->orderByDesc('id')
                    ->limit(6)
                    ->get() as $pay
            ) {
                $payer = $pay->user;
                $activity[] = [
                    'id' => 'pay-'.$pay->id,
                    'type' => 'purchase',
                    'title' => 'Wallet recharged',
                    'detail' => trim(($payer?->display_name ?: $payer?->name ?: 'Member').' · ₹'.number_format((float) $pay->amount, 2)),
                    'at' => optional($pay->created_at)?->toIso8601String(),
                    'time' => optional($pay->created_at)?->diffForHumans(),
                    'href' => $pay->user_id ? '/admin/members/'.$pay->user_id : '/admin/members',
                ];
            }
            usort($activity, function ($a, $b) {
                return strcmp((string) ($b['at'] ?? ''), (string) ($a['at'] ?? ''));
            });
            $activity = array_slice($activity, 0, 10);

            $recentPayments = TalkPayment::query()
                ->with(['user:id,name,display_name,email,dob,city,gender'])
                ->where('status', 'paid')
                ->orderByDesc('id')
                ->limit(6)
                ->get()
                ->map(function (TalkPayment $p) {
                    $meta = is_array($p->meta) ? $p->meta : [];
                    $u = $p->user;

                    return [
                        'id' => $p->id,
                        'amountInr' => round((float) $p->amount, 2),
                        'coins' => isset($meta['coins']) ? round((float) $meta['coins'], 2) : null,
                        'label' => $meta['label'] ?? 'Wallet recharge',
                        'status' => 'Completed',
                        'time' => optional($p->created_at)?->diffForHumans(),
                        'at' => optional($p->created_at)?->toIso8601String(),
                        'user' => $u ? [
                            'id' => (string) $u->id,
                            'name' => $u->display_name ?: $u->name,
                            'age' => $u->age,
                            'city' => $u->city,
                            'gender' => $u->gender,
                        ] : null,
                    ];
                })
                ->values()
                ->all();

            $topEarners = CoinBilling::topWomenEarnersByChannel(5);
        }

        return [
            'members' => $members,
            'registered' => $registered,
            'incompleteProfiles' => max(0, $members - $registered),
            'online' => $online,
            'verified' => $verifiedCount,
            'activeMembers' => $activeMembers,
            'pendingVerification' => $pendingVerification,
            'suspended' => $blocked,
            'blocked' => $blocked,
            'earning' => $earning,
            'women' => $women,
            'men' => $men,
            'conversations' => $light ? 0 : Conversation::query()->count(),
            'messages' => $light ? 0 : Message::query()->count(),
            'pendingWithdrawals' => $pendingWithdrawals,
            'pendingWithdrawInr' => $pendingWithdrawInr,
            'paidWithdrawInr' => $paidWithdrawInr,
            'paidWithdrawals' => $paidWithdrawals,
            'attentionCount' => $pendingVerification + $pendingWithdrawals + $blocked,
            'updatedAt' => now()->toIso8601String(),
            'coinPriceInr' => $rates['coinPriceInr'] ?? $rates['rupeesPerCoin'],
            'packCoins' => $rates['packCoins'],
            'packPriceInr' => $rates['packPriceInr'],
            'membersTrendPct' => $membersTrendPct,
            'newMembersWeek' => $newThisWeek,
            'totalCoins' => $totalCoins,
            'walletBalanceInr' => $walletBalanceInr,
            'weekly' => $weekly,
            'recentActivity' => $activity,
            'recentPayments' => $recentPayments,
            'topEarners' => $topEarners,
            'system' => [
                'server' => 'online',
                'database' => $dbOk ? 'connected' : 'error',
                'api' => 'healthy',
                'websocket' => 'connected',
            ],
            ...$revenue,
        ];
    }

    public function users(Request $request)
    {
        $q = trim((string) $request->query('q', ''));
        $status = $request->query('status', 'all');
        $gender = $request->query('gender', 'all');
        $onlineOnly = filter_var($request->query('online', false), FILTER_VALIDATE_BOOLEAN);
        $earningOnly = filter_var($request->query('earning', false), FILTER_VALIDATE_BOOLEAN);

        $query = User::query()->orderByDesc('id');

        if ($q !== '') {
            $query->where(function ($builder) use ($q) {
                $builder->where('email', 'like', "%{$q}%")
                    ->orWhere('name', 'like', "%{$q}%")
                    ->orWhere('display_name', 'like', "%{$q}%")
                    ->orWhere('phone', 'like', "%{$q}%")
                    ->orWhere('city', 'like', "%{$q}%")
                    ->orWhere('district', 'like', "%{$q}%")
                    ->orWhere('country', 'like', "%{$q}%")
                    ->orWhereJsonContains('languages', $q);
                $id = ltrim($q, '#');
                if (ctype_digit($id) && strlen($id) <= 18) {
                    $builder->orWhere('id', (int) $id);
                }
            });
        }

        if ($gender && $gender !== 'all') {
            $query->where('gender', $gender);
        }

        if ($onlineOnly) {
            $query->currentlyOnline();
        }

        if ($earningOnly) {
            $query->where('earning_joined', true);
        }

        if ($status && $status !== 'all') {
            if ($status === 'Verified') {
                $query->where(function ($builder) {
                    $builder->where('verified', true)->orWhere('selfie_status', 'Verified');
                });
            } elseif (strcasecmp((string) $status, 'Pending review') === 0) {
                // Same rules as stats.pendingVerification so the count matches the list.
                $query->where(function ($builder) {
                    $builder->where('selfie_status', 'Pending review')
                        ->orWhere('selfie_status', 'Action required')
                        ->orWhere(function ($q2) {
                            $q2->where('registration_complete', true)->where('verified', false)
                                ->where(fn ($statusQuery) => $statusQuery->whereNull('selfie_status')->orWhere('selfie_status', '!=', 'Not required'));
                        });
                });
            } elseif (in_array($status, ['Action required', 'Not started'], true)) {
                $query->where('selfie_status', $status);
            } elseif (in_array(strtolower((string) $status), ['online'], true)) {
                $query->currentlyOnline();
            } elseif (in_array(strtolower((string) $status), ['blocked', 'suspended'], true)) {
                $query->whereRaw('LOWER(status) = ?', ['suspended']);
            } elseif (strcasecmp((string) $status, 'Active') === 0) {
                $query->whereRaw('LOWER(status) = ?', ['active']);
            } else {
                $normalized = $this->normalizeMemberStatus((string) $status);
                if ($normalized) {
                    $query->whereRaw('LOWER(status) = ?', [$normalized]);
                } else {
                    $query->where('status', $status);
                }
            }
        }

        // Women / Men section views need peer spend & earn breakdowns on the list.
        // Default wallet=false: full wallet summaries are expensive (N× queries) and make list tabs hang.
        $withMoney = is_string($gender) && in_array($gender, ['Woman', 'Man'], true);
        $withWallet = $withMoney || filter_var($request->query('wallet', false), FILTER_VALIDATE_BOOLEAN);
        $limit = (int) $request->query('limit', 80);
        if ($limit < 1) {
            $limit = 80;
        }
        if ($limit > 200) {
            $limit = 200;
        }

        $page = null;
        if ($request->has('perPage')) {
            $filters = $request->validate([
                'perPage' => 'required|integer|in:10,25,50,100',
                'page' => 'integer|min:1',
                'from' => 'nullable|date_format:Y-m-d',
                'to' => 'nullable|date_format:Y-m-d',
                'sort' => 'nullable|in:newest,oldest,name',
            ]);
            if (! empty($filters['from'])) {
                $query->where('created_at', '>=', $filters['from'].' 00:00:00');
            }
            if (! empty($filters['to'])) {
                $query->where('created_at', '<', Carbon::parse($filters['to'])->addDay()->toDateString());
            }
            match ($filters['sort'] ?? 'newest') {
                'oldest' => $query->reorder('id'),
                'name' => $query->reorder('name')->orderBy('id'),
                default => $query,
            };
        } else {
            $total = (clone $query)->count();
        }
        $query
            ->addSelect(['latest_payout_video_status' => $this->latestMemberPayoutVideoStatus()])
            ->with(['verifications' => function ($q) {
                $q->orderByDesc('id');
            }]);
        if (isset($filters)) {
            $page = $query->paginate((int) $filters['perPage']);
        }
        $users = $page ? $page->getCollection() : $query->limit($limit)->get();
        $ids = $users->pluck('id')->map(fn ($id) => (int) $id)->all();
        $conversationCounts = [];
        if ($ids !== []) {
            $asOne = Conversation::query()
                ->whereIn('user_one_id', $ids)
                ->selectRaw('user_one_id as uid, COUNT(*) as c')
                ->groupBy('user_one_id')
                ->pluck('c', 'uid');
            $asTwo = Conversation::query()
                ->whereIn('user_two_id', $ids)
                ->selectRaw('user_two_id as uid, COUNT(*) as c')
                ->groupBy('user_two_id')
                ->pluck('c', 'uid');
            foreach ($ids as $id) {
                $conversationCounts[$id] = (int) ($asOne[$id] ?? 0) + (int) ($asTwo[$id] ?? 0);
            }
        }
        $rows = $users->map(function (User $user) use ($withMoney, $withWallet, $conversationCounts) {
            $row = $user->toAdminArray(false, $withWallet || $withMoney, false);
            $chatCount = (int) ($conversationCounts[(int) $user->id] ?? 0);
            $row['chats'] = $chatCount;
            $row['conversationCount'] = $chatCount;
            $row['payoutVerification'] = $this->memberPayoutStatus($user, $user->latest_payout_video_status);
            if ($withMoney) {
                $money = CoinBilling::memberMoneyLedger($user);
                $row['money'] = $money;
                $row['wallet'] = [
                    'role' => $money['role'] ?? null,
                    'coinPriceInr' => $money['coinPriceInr'] ?? null,
                    'balanceCoins' => $money['balanceCoins'] ?? 0,
                    'balanceInr' => $money['balanceInr'] ?? 0,
                    'purchasedCoins' => $money['purchasedCoins'] ?? 0,
                    'purchasedInr' => $money['purchasedInr'] ?? 0,
                    'spentCoins' => $money['spentCoins'] ?? 0,
                    'spentInr' => $money['spentInr'] ?? 0,
                    'earnedInr' => $money['earnedInr'] ?? 0,
                    'grossInr' => $money['grossInr'] ?? 0,
                    'adminCommissionInr' => $money['adminCommissionInr'] ?? 0,
                    'peersSpentWith' => $money['peersSpentWith'] ?? 0,
                    'spendersCount' => $money['spendersCount'] ?? 0,
                ];
            }

            return $row;
        });

        return response()->json([
            'users' => $rows,
            'total' => $page?->total() ?? $total,
            'online' => $rows->filter(fn ($row) => ! empty($row['online']))->count(),
            ...($page ? ['page' => $page->currentPage(), 'lastPage' => $page->lastPage()] : []),
        ]);
    }

    public function reports(Request $request)
    {
        $this->requireSuperAdmin($request);
        $data = $request->validate([
            'q' => 'nullable|string|max:100',
            'status' => 'nullable|in:'.implode(',', Report::STATUSES),
            'page' => 'integer|min:1',
            'perPage' => 'integer|in:10,25,50,100',
            'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d',
            'sort' => 'nullable|in:newest,oldest',
        ]);
        $reports = Report::query()->whereNotIn('reason', Report::REVIEW_REASONS)
            ->where('priority', '!=', 'urgent')
            ->with(['reporter:id,name,display_name', 'reported:id,name,display_name']);
        if (! empty($data['status'])) {
            $reports->where('status', $data['status']);
        }
        if (! empty($data['from'])) {
            $reports->where('created_at', '>=', $data['from'].' 00:00:00');
        }
        if (! empty($data['to'])) {
            $reports->where('created_at', '<', Carbon::parse($data['to'])->addDay()->toDateString());
        }
        if ($term = trim($data['q'] ?? '')) {
            $reports->where(function ($query) use ($term) {
                $query->where('reason', 'like', '%'.$term.'%');
                if (ctype_digit(ltrim($term, '#'))) {
                    $query->orWhere('id', (int) ltrim($term, '#'))->orWhere('reported_user_id', (int) ltrim($term, '#'));
                }
            });
        }
        $page = $reports->orderBy('id', ($data['sort'] ?? '') === 'oldest' ? 'asc' : 'desc')
            ->paginate((int) ($data['perPage'] ?? 10), [
                'id', 'reporter_id', 'reported_user_id', 'reason', 'details', 'status', 'created_at',
            ]);

        return response()->json($page)->header('Cache-Control', 'private, no-store');
    }

    public function show(int $id)
    {
        $user = User::query()
            ->addSelect(['latest_payout_video_status' => $this->latestMemberPayoutVideoStatus()])
            ->with(['verifications' => function ($q) {
                $q->orderByDesc('id')->limit(20);
            }])->findOrFail($id);

        return response()->json([
            'user' => [
                ...$user->toAdminArray(true),
                'payoutVerification' => $this->memberPayoutStatus($user, $user->latest_payout_video_status),
            ],
        ]);
    }

    public function memberReview(int $id)
    {
        return response()->json([
            ...$this->show($id)->getData(true),
            'reviews' => DB::table('admin_member_reviews')->where('user_id', $id)
                ->latest('id')->limit(30)->get(['actor', 'decision', 'reason', 'created_at']),
        ]);
    }

    public function reviewMember(Request $request, int $id)
    {
        $data = $request->validate([
            'decision' => 'required|in:approved,rejected',
            'reason' => 'nullable|required_if:decision,rejected|string|max:500',
            'attemptId' => 'present|nullable|integer|min:1',
            'selfieStatus' => 'present|nullable|string|max:40',
            'verificationScore' => 'nullable|integer|min:0|max:100',
        ]);
        DB::transaction(function () use ($data, $id, $request) {
            $user = User::query()->lockForUpdate()->findOrFail($id);
            $attempt = $user->verifications()->latest('id')->lockForUpdate()->first();
            abort_if($user->verified || $user->selfie_status === 'Verified', 409, 'The member is already verified.');
            abort_unless($user->selfie_status === $data['selfieStatus']
                && $attempt?->id === ($data['attemptId'] === null ? null : (int) $data['attemptId']),
                409, 'Verification changed. Reopen the review before making a decision.');

            $approved = $data['decision'] === 'approved';
            if (! $approved && $user->selfie_status === 'Action required' && (! $attempt || $attempt->status === 'rejected')) {
                abort(409, 'The current verification has already been rejected.');
            }
            $score = array_key_exists('verificationScore', $data) && $data['verificationScore'] !== null
                ? (int) $data['verificationScore']
                : $user->verification_score;
            $actor = $request->attributes->get('admin_email') ?: 'admin API key';
            if ($approved) {
                GenderVerificationService::markApproved($user, $attempt, $actor);
                if ($score !== null) {
                    $user->forceFill(['verification_score' => $score])->save();
                }
            } else {
                GenderVerificationService::markRejected($user, $attempt, $data['reason'] ?? null, $actor);
                $user->forceFill(['verification_score' => null])->save();
            }
            DB::table('admin_member_reviews')->insert([
                'user_id' => $id, 'verification_id' => $attempt?->id, 'decision' => $data['decision'],
                'actor' => $actor,
                'reason' => $data['reason'] ?? null, 'created_at' => now(),
            ]);
        }, 3);
        CoinBilling::forgetAdminMoneyCaches();

        return $this->memberReview($id);
    }

    public function update(Request $request, int $id)
    {
        $user = User::findOrFail($id);

        $validator = Validator::make($request->all(), [
            'status' => 'nullable|string|max:40',
            'verified' => 'nullable',
            'selfieStatus' => 'nullable|string|max:40',
            'verificationScore' => 'nullable|integer|min:0|max:100',
            'earningJoined' => 'nullable|boolean',
            'notes' => 'nullable|string|max:1000',
            'coins' => 'nullable|numeric|min:0|max:10000000',
            'coinsAdjust' => 'nullable|numeric|min:-1000000|max:1000000',
            'bankVerificationStatus' => 'nullable|in:pending,verified,invalid,unverified',
            'bankVerificationRemarks' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid update.', 'errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();

        if (isset($data['coins']) || isset($data['coinsAdjust'])) {
            return response()->json(['message' => 'Use Recharges → User Wallets to confirm and audit wallet adjustments.'], 422);
        }

        if (array_key_exists('status', $data) && $data['status'] !== null) {
            $normalized = $this->normalizeMemberStatus((string) $data['status']);
            if ($normalized) {
                if ($normalized === 'suspended') {
                    $user->suspendByModerator();
                } else {
                    $user->status = $normalized;
                }
            }
        }

        if (array_key_exists('selfieStatus', $data) && $data['selfieStatus'] !== null) {
            $user->selfie_status = $data['selfieStatus'];
            if ($data['selfieStatus'] === 'Verified') {
                $user->verified = true;
            }
            if (in_array($data['selfieStatus'], ['Not started', 'Action required', 'Pending review'], true)) {
                $user->verified = false;
            }
        }

        if (array_key_exists('verificationScore', $data)) {
            $user->verification_score = $data['verificationScore'] === null
                ? null
                : max(0, min(100, (int) $data['verificationScore']));
        }

        if (array_key_exists('verified', $data) && $data['verified'] !== null) {
            $verified = $data['verified'];
            if (is_string($verified)) {
                if ($verified === 'Verified') {
                    $user->verified = true;
                    $user->selfie_status = 'Verified';
                } elseif (in_array($verified, ['Pending review', 'Action required', 'Not started'], true)) {
                    $user->verified = false;
                    $user->selfie_status = $verified;
                }
            } else {
                $user->verified = (bool) $verified;
                if ($user->verified) {
                    $user->selfie_status = 'Verified';
                }
            }
        }

        if (array_key_exists('earningJoined', $data) && $data['earningJoined'] !== null) {
            $user->earning_joined = (bool) $data['earningJoined'];
        }

        if (array_key_exists('notes', $data)) {
            $settings = $user->settings ?? [];
            $settings['adminNotes'] = $data['notes'];
            $user->settings = $settings;
        }

        $user->save();

        if (array_key_exists('bankVerificationStatus', $data) && $data['bankVerificationStatus'] !== null) {
            $actor = $request->attributes->get('admin_email') ?: 'admin';
            $user = BankVerificationService::setStatus(
                $user->fresh(),
                (string) $data['bankVerificationStatus'],
                $data['bankVerificationRemarks'] ?? null,
                is_string($actor) ? $actor : 'admin'
            );
        }

        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => 'Member updated.',
            'user' => $user->fresh()->toAdminArray(true),
        ]);
    }

    private function coinSettingsPayload(): array
    {
        $rates = CoinBilling::rates();
        $woman = CoinBilling::womanRates();
        $split = CoinBilling::revenueSplit();
        $revenue = CoinBilling::platformRevenueSummary();

        $offers = CoinBilling::purchaseOffers(false);
        $lowBalance = CoinBilling::lowBalanceSettings((float) $rates['rupeesPerCoin']);

        return [
            'settings' => [
                'coinPackCoins' => $rates['packCoins'],
                'coinPackPriceInr' => $rates['packPriceInr'],
                'coinPriceInr' => $rates['coinPriceInr'] ?? $rates['rupeesPerCoin'],
                'messageCoins' => $rates['messageCoins'],
                'imageMessageCoins' => $rates['imageMessageCoins'] ?? 30,
                'audioCoinsPerSec' => $rates['audioCoinsPerSec'],
                'videoOpenCoinsPerSec' => $rates['videoOpenCoinsPerSec'],
                'videoMaskCoinsPerSec' => $rates['videoMaskCoinsPerSec'],
                'audioCoinsPerMin' => $rates['audioCoinsPerMin'],
                'videoMaskCoinsPerMin' => $rates['videoMaskCoinsPerMin'],
                'videoOpenCoinsPerMin' => $rates['videoOpenCoinsPerMin'],
                'audioEnabled' => (bool) ($rates['services']['audioEnabled'] ?? true),
                'videoEnabled' => (bool) ($rates['services']['videoEnabled'] ?? true),
                'messageEnabled' => (bool) ($rates['services']['messageEnabled'] ?? true),
                'womanEarnChatInr' => $woman['chat'],
                'womanEarnVoiceInr' => $woman['voice'],
                'womanEarnVideoMaskInr' => $woman['videoMask'],
                'womanEarnVideoOpenInr' => $woman['videoOpen'],
                'womanSharePct' => $split['womanSharePct'],
                'adminCommissionPct' => $split['adminCommissionPct'],
                'purchaseOffers' => $offers,
                'voiceMessageCoins' => $rates['voiceMessageCoins'] ?? $rates['messageCoins'],
                'chatTextTtlSeconds' => ChatPrivacy::textTtlSeconds(),
                'chatImageViewTtlSeconds' => ChatPrivacy::imageViewTtlSeconds(),
                'chatVoicePlaybackLimit' => ChatPrivacy::voicePlaybackLimit(),
                'chatVoiceMaxSeconds' => ChatPrivacy::voiceMaxSeconds(),
                'chatPrivacyBannerSeconds' => ChatPrivacy::privacyBannerSeconds(),
                'lowBalancePopupEnabled' => $lowBalance['enabled'],
                'lowBalanceThresholdInr' => $lowBalance['thresholdInr'],
                'lowBalanceTitle' => $lowBalance['title'],
                'lowBalanceMessage' => $lowBalance['message'],
                'lowBalanceCooldownSeconds' => $lowBalance['cooldownSeconds'],
            ],
            'purchaseOffers' => $offers,
            'chatPrivacy' => ChatPrivacy::settings(),
            'rates' => $rates,
            'womanRates' => $woman,
            'split' => $split,
            'revenue' => $revenue,
            'help' => [
                'coinPrice' => 'Price of 1 credit in ₹ (default ₹1). Editing this updates pack price.',
                'pack' => 'Wallet credits added per recharge and the recharge amount in ₹.',
                'offers' => 'Four recharge options men see (low → high). Set wallet credits, ₹ price, label & offer badge.',
                'message' => 'Wallet credits deducted per chat message sent (not per second).',
                'imageMessage' => 'Wallet credits deducted per chat image send.',
                'audio' => 'Wallet credits per second for audio calls (locked for active sessions).',
                'videoOpen' => 'Wallet credits per second for video calls (locked for active sessions).',
                'services' => 'Enable/disable paid audio, video, and messaging without a code deploy.',
                'womanEarn' => 'Gross INR rates before woman/admin split.',
                'split' => 'Of each credit value: woman share + admin commission (default 80 / 20).',
                'lowBalance' => 'Low-balance popup for men: shown when wallet value (₹) is at or below the threshold, at most once per cooldown. Use {balance} and {threshold} in the message.',
            ],
        ];
    }

    public function coinSettings()
    {
        return response()->json($this->coinSettingsPayload());
    }

    public function updateCoinSettings(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'coinPackCoins' => 'required|numeric|min:1|max:100000',
            'coinPackPriceInr' => 'required|numeric|min:0.01|max:100000',
            'coinPriceInr' => 'nullable|numeric|min:0.0001|max:10000',
            'messageCoins' => 'required|numeric|min:0.01|max:10000',
            'imageMessageCoins' => 'required|numeric|min:0.01|max:10000',
            'voiceMessageCoins' => 'nullable|numeric|min:0.01|max:10000',
            'audioCoinsPerSec' => 'nullable|numeric|min:0.01|max:100000',
            'videoOpenCoinsPerSec' => 'nullable|numeric|min:0.01|max:100000',
            'videoMaskCoinsPerSec' => 'nullable|numeric|min:0.01|max:100000',
            'audioCoinsPerMin' => 'nullable|numeric|min:0.01|max:100000',
            'videoMaskCoinsPerMin' => 'nullable|numeric|min:0.01|max:100000',
            'videoOpenCoinsPerMin' => 'nullable|numeric|min:0.01|max:100000',
            'audioEnabled' => 'nullable|boolean',
            'videoEnabled' => 'nullable|boolean',
            'messageEnabled' => 'nullable|boolean',
            'womanEarnChatInr' => 'nullable|numeric|min:0|max:100000',
            'womanEarnVoiceInr' => 'nullable|numeric|min:0|max:100000',
            'womanEarnVideoMaskInr' => 'nullable|numeric|min:0|max:100000',
            'womanEarnVideoOpenInr' => 'nullable|numeric|min:0|max:100000',
            'womanSharePct' => 'nullable|numeric|min:0|max:100',
            'adminCommissionPct' => 'nullable|numeric|min:0|max:100',
            'purchaseOffers' => 'nullable|array|min:1|max:8',
            'purchaseOffers.*.key' => 'nullable|string|max:40',
            'purchaseOffers.*.coins' => 'required_with:purchaseOffers|numeric|min:1|max:1000000',
            'purchaseOffers.*.priceInr' => 'required_with:purchaseOffers|numeric|min:0.01|max:1000000',
            'purchaseOffers.*.label' => 'nullable|string|max:80',
            'purchaseOffers.*.badge' => 'nullable|string|max:40',
            'purchaseOffers.*.enabled' => 'nullable|boolean',
            'purchaseOffers.*.sort' => 'nullable|integer|min:0|max:100',
            'chatTextTtlSeconds' => 'nullable|integer|min:60|max:604800',
            'chatImageViewTtlSeconds' => 'nullable|integer|min:5|max:3600',
            'chatVoicePlaybackLimit' => 'nullable|integer|min:1|max:10',
            'chatVoiceMaxSeconds' => 'nullable|integer|min:3|max:120',
            'chatPrivacyBannerSeconds' => 'nullable|integer|min:3|max:120',
            'lowBalancePopupEnabled' => 'nullable|boolean',
            'lowBalanceThresholdInr' => 'nullable|numeric|min:0|max:100000',
            'lowBalanceTitle' => 'nullable|string|max:80',
            'lowBalanceMessage' => 'nullable|string|max:300',
            'lowBalanceCooldownSeconds' => 'nullable|integer|min:0|max:86400',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid credit settings.', 'errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();
        $packCoins = (float) $data['coinPackCoins'];
        $packPrice = (float) $data['coinPackPriceInr'];
        $coinPrice = array_key_exists('coinPriceInr', $data) && $data['coinPriceInr'] !== null
            ? (float) $data['coinPriceInr']
            : ($packCoins > 0 ? round($packPrice / $packCoins, 4) : 1);
        // 1-coin price is authoritative: pack ₹ = coins × price per coin.
        if ($coinPrice > 0 && $packCoins > 0) {
            $packPrice = round($packCoins * $coinPrice, 4);
        }

        $audioSec = array_key_exists('audioCoinsPerSec', $data) && $data['audioCoinsPerSec'] !== null
            ? (float) $data['audioCoinsPerSec']
            : (isset($data['audioCoinsPerMin']) ? round(((float) $data['audioCoinsPerMin']) / 60, 4) : 1);
        $videoSec = array_key_exists('videoOpenCoinsPerSec', $data) && $data['videoOpenCoinsPerSec'] !== null
            ? (float) $data['videoOpenCoinsPerSec']
            : (isset($data['videoOpenCoinsPerMin']) ? round(((float) $data['videoOpenCoinsPerMin']) / 60, 4) : 10);
        $maskSec = array_key_exists('videoMaskCoinsPerSec', $data) && $data['videoMaskCoinsPerSec'] !== null
            ? (float) $data['videoMaskCoinsPerSec']
            : (isset($data['videoMaskCoinsPerMin']) ? round(((float) $data['videoMaskCoinsPerMin']) / 60, 4) : $videoSec);

        $pairs = [
            'coin_pack_coins' => $packCoins,
            'coin_pack_price_inr' => $packPrice,
            'coin_price_inr' => $coinPrice,
            'message_coins' => $data['messageCoins'],
            'image_message_coins' => $data['imageMessageCoins'],
            'voice_message_coins' => array_key_exists('voiceMessageCoins', $data) && $data['voiceMessageCoins'] !== null
                ? $data['voiceMessageCoins']
                : $data['messageCoins'],
            'audio_coins_per_sec' => $audioSec,
            'video_open_coins_per_sec' => $videoSec,
            'video_mask_coins_per_sec' => $maskSec,
            'audio_coins_per_min' => round($audioSec * 60, 4),
            'video_open_coins_per_min' => round($videoSec * 60, 4),
            'video_mask_coins_per_min' => round($maskSec * 60, 4),
            'service_audio_enabled' => array_key_exists('audioEnabled', $data) ? ((bool) $data['audioEnabled'] ? 1 : 0) : 1,
            'service_video_enabled' => array_key_exists('videoEnabled', $data) ? ((bool) $data['videoEnabled'] ? 1 : 0) : 1,
            'service_message_enabled' => array_key_exists('messageEnabled', $data) ? ((bool) $data['messageEnabled'] ? 1 : 0) : 1,
        ];
        if (array_key_exists('womanEarnChatInr', $data) && $data['womanEarnChatInr'] !== null) {
            $pairs['woman_earn_chat_inr'] = $data['womanEarnChatInr'];
        }
        if (array_key_exists('womanEarnVoiceInr', $data) && $data['womanEarnVoiceInr'] !== null) {
            $pairs['woman_earn_voice_inr'] = $data['womanEarnVoiceInr'];
        }
        if (array_key_exists('womanEarnVideoMaskInr', $data) && $data['womanEarnVideoMaskInr'] !== null) {
            $pairs['woman_earn_video_mask_inr'] = $data['womanEarnVideoMaskInr'];
        }
        if (array_key_exists('womanEarnVideoOpenInr', $data) && $data['womanEarnVideoOpenInr'] !== null) {
            $pairs['woman_earn_video_open_inr'] = $data['womanEarnVideoOpenInr'];
        }

        $hasWomanShare = array_key_exists('womanSharePct', $data) && $data['womanSharePct'] !== null;
        $hasAdminShare = array_key_exists('adminCommissionPct', $data) && $data['adminCommissionPct'] !== null;
        if ($hasWomanShare || $hasAdminShare) {
            $womanPct = $hasWomanShare ? (float) $data['womanSharePct'] : (100 - (float) $data['adminCommissionPct']);
            $adminPct = $hasAdminShare ? (float) $data['adminCommissionPct'] : (100 - $womanPct);
            if ($hasWomanShare && ! $hasAdminShare) {
                $adminPct = 100 - $womanPct;
            } elseif ($hasAdminShare && ! $hasWomanShare) {
                $womanPct = 100 - $adminPct;
            }
            $womanPct = max(0, min(100, $womanPct));
            $adminPct = max(0, min(100, $adminPct));
            $sum = $womanPct + $adminPct;
            if ($sum <= 0) {
                $womanPct = 80;
                $adminPct = 20;
            } elseif (abs($sum - 100) > 0.01) {
                $womanPct = round(($womanPct / $sum) * 100, 2);
                $adminPct = round(100 - $womanPct, 2);
            }
            $pairs['earn_woman_share_pct'] = $womanPct;
            $pairs['earn_admin_commission_pct'] = $adminPct;
        }

        if (array_key_exists('chatTextTtlSeconds', $data) && $data['chatTextTtlSeconds'] !== null) {
            $pairs['chat_text_ttl_seconds'] = (int) $data['chatTextTtlSeconds'];
        }
        if (array_key_exists('chatImageViewTtlSeconds', $data) && $data['chatImageViewTtlSeconds'] !== null) {
            $pairs['chat_image_view_ttl_seconds'] = (int) $data['chatImageViewTtlSeconds'];
        }
        if (array_key_exists('chatVoicePlaybackLimit', $data) && $data['chatVoicePlaybackLimit'] !== null) {
            $pairs['chat_voice_playback_limit'] = (int) $data['chatVoicePlaybackLimit'];
        }
        if (array_key_exists('chatVoiceMaxSeconds', $data) && $data['chatVoiceMaxSeconds'] !== null) {
            $pairs['chat_voice_max_seconds'] = (int) $data['chatVoiceMaxSeconds'];
        }
        if (array_key_exists('chatPrivacyBannerSeconds', $data) && $data['chatPrivacyBannerSeconds'] !== null) {
            $pairs['chat_privacy_banner_seconds'] = (int) $data['chatPrivacyBannerSeconds'];
        }
        if (array_key_exists('lowBalancePopupEnabled', $data) && $data['lowBalancePopupEnabled'] !== null) {
            $pairs['low_balance_popup_enabled'] = (bool) $data['lowBalancePopupEnabled'] ? 1 : 0;
        }
        if (array_key_exists('lowBalanceThresholdInr', $data) && $data['lowBalanceThresholdInr'] !== null) {
            $pairs['low_balance_threshold_inr'] = round((float) $data['lowBalanceThresholdInr'], 2);
        }
        if (array_key_exists('lowBalanceTitle', $data)) {
            $pairs['low_balance_title'] = trim((string) $data['lowBalanceTitle']);
        }
        if (array_key_exists('lowBalanceMessage', $data)) {
            $pairs['low_balance_message'] = trim((string) $data['lowBalanceMessage']);
        }
        if (array_key_exists('lowBalanceCooldownSeconds', $data) && $data['lowBalanceCooldownSeconds'] !== null) {
            $pairs['low_balance_cooldown_seconds'] = (int) $data['lowBalanceCooldownSeconds'];
        }

        AppSetting::putMany($pairs);
        Cache::forget('talk_coin_packs_v1');

        if (! empty($data['purchaseOffers']) && is_array($data['purchaseOffers'])) {
            CoinBilling::savePurchaseOffers($data['purchaseOffers']);
        }
        CoinBilling::forgetAdminMoneyCaches();

        return response()->json(array_merge(
            ['message' => 'Coin settings saved.'],
            $this->coinSettingsPayload()
        ));
    }

    /**
     * Allocate already paid and in-flight payouts against daily earnings, oldest day first.
     * Saved allocations are used for new admin payouts; older/manual withdrawals are
     * deterministically attributed here so the daily settlement view remains reconcilable.
     *
     * @param  list<array<string, mixed>>  $earningDays
     * @param  iterable<WithdrawalRequest>  $withdrawals
     * @return array<string, array<string, int>>
     */
    private function buildDailySettlementBalances(array $earningDays, iterable $withdrawals): array
    {
        $balances = [];
        foreach ($earningDays as $day) {
            $date = (string) ($day['date'] ?? '');
            if ($date === '') {
                continue;
            }
            $balances[$date] = [
                'earnedPaise' => (int) round(((float) ($day['total'] ?? 0)) * 100),
                'paidPaise' => 0,
                'pendingPaise' => 0,
                'processingPaise' => 0,
                'availablePaise' => 0,
            ];
        }
        ksort($balances);

        foreach ($withdrawals as $withdrawal) {
            if (! in_array($withdrawal->status, ['paid', 'pending', 'approved', 'processing'], true)) {
                continue;
            }

            $state = match ($withdrawal->status) {
                'paid' => 'paidPaise',
                'processing' => 'processingPaise',
                default => 'pendingPaise',
            };
            $allocations = is_array($withdrawal->settlement_allocations)
                ? $withdrawal->settlement_allocations
                : [];

            if ($allocations === []) {
                $remaining = (int) round(((float) $withdrawal->amount) * 100);
                foreach (array_keys($balances) as $date) {
                    $day = &$balances[$date];
                    $available = max(0, $day['earnedPaise'] - $day['paidPaise'] - $day['pendingPaise'] - $day['processingPaise']);
                    $take = min($remaining, $available);
                    if ($take > 0) {
                        $day[$state] += $take;
                        $remaining -= $take;
                    }
                    unset($day);
                    if ($remaining <= 0) {
                        break;
                    }
                }

                continue;
            }

            foreach ($allocations as $allocation) {
                $date = (string) ($allocation['date'] ?? '');
                $amount = (int) round(((float) ($allocation['amount'] ?? 0)) * 100);
                if ($date === '' || $amount <= 0) {
                    continue;
                }
                if (! isset($balances[$date])) {
                    $balances[$date] = [
                        'earnedPaise' => 0,
                        'paidPaise' => 0,
                        'pendingPaise' => 0,
                        'processingPaise' => 0,
                        'availablePaise' => 0,
                    ];
                }
                $balances[$date][$state] += $amount;
            }
        }

        foreach ($balances as &$day) {
            $day['availablePaise'] = max(0, $day['earnedPaise'] - $day['paidPaise'] - $day['pendingPaise'] - $day['processingPaise']);
        }
        unset($day);
        ksort($balances);

        return $balances;
    }

    /** @param array<string, array<string, int>> $balances
     * @return list<array{date:string,amount:string}>
     */
    private function allocatePayoutByDay(array $balances, int $amountPaise): array
    {
        $allocations = [];
        foreach ($balances as $date => $day) {
            $take = min($amountPaise, max(0, (int) ($day['availablePaise'] ?? 0)));
            if ($take <= 0) {
                continue;
            }
            $allocations[] = [
                'date' => $date,
                'amount' => number_format($take / 100, 2, '.', ''),
            ];
            $amountPaise -= $take;
            if ($amountPaise <= 0) {
                break;
            }
        }

        return $amountPaise > 0 ? [] : $allocations;
    }

    public function razorpayBalance(RazorpayService $razorpay): array
    {
        $configured = filled(config('services.razorpayx.key_id'))
            && filled(config('services.razorpayx.key_secret'));

        if (! $configured) {
            return [
                'available' => false,
                'currency' => 'INR',
                'accountCount' => 0,
                'reason' => 'RazorpayX API keys are not configured on the server.',
                'payoutsEnabled' => $razorpay->payoutsEnabled(),
            ];
        }

        try {
            $payload = Cache::remember('admin_razorpayx_banking_balances_v1', now()->addSeconds(60), function () use ($razorpay) {
                $response = $razorpay->getRazorpayXBankingBalances();
                $items = collect($response['items'] ?? [])->filter(fn ($item) => strtoupper((string) ($item['currency'] ?? 'INR')) === 'INR');
                $latestRefresh = $items->max(fn ($item) => (int) ($item['refreshed_at'] ?? 0));

                return [
                    'available' => $items->isNotEmpty(),
                    'currency' => 'INR',
                    'totalBalanceInr' => round($items->sum(fn ($item) => ((int) ($item['amount'] ?? 0)) / 100), 2),
                    'availableBalanceInr' => round($items->sum(fn ($item) => ((int) ($item['available_amount'] ?? $item['amount'] ?? 0)) / 100), 2),
                    'accountCount' => $items->count(),
                    'refreshedAt' => $latestRefresh > 0 ? Carbon::createFromTimestamp($latestRefresh, 'UTC')->toIso8601String() : null,
                    'reason' => $items->isEmpty()
                        ? 'RazorpayX returned no INR Current Account balances for these keys.'
                        : null,
                ];
            });
            $payload['payoutsEnabled'] = $razorpay->payoutsEnabled();

            return $payload;
        } catch (Throwable $e) {
            Log::warning('admin_razorpayx_balance_unavailable', [
                'error_type' => get_class($e),
                'message' => $e->getMessage(),
            ]);
            Cache::forget('admin_razorpayx_banking_balances_v1');

            return [
                'available' => false,
                'currency' => 'INR',
                'accountCount' => 0,
                'reason' => $e->getMessage() !== ''
                    ? $e->getMessage()
                    : 'RazorpayX balance is unavailable.',
                'payoutsEnabled' => $razorpay->payoutsEnabled(),
            ];
        }
    }

    public function femaleEarningsSettlements(Request $request, RazorpayService $razorpay)
    {
        $validator = Validator::make($request->query(), [
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Choose valid settlement dates.', 'errors' => $validator->errors()], 422);
        }

        $tz = 'Asia/Kolkata';
        $today = now($tz)->toDateString();
        $from = Carbon::parse($validator->validated()['from'] ?? now($tz)->subDays(29)->toDateString(), $tz)->startOfDay();
        $to = Carbon::parse($validator->validated()['to'] ?? $today, $tz)->startOfDay();
        if ($from->gt($to) || $from->diffInDays($to) > 365) {
            return response()->json(['message' => 'Settlement date range must be within 365 days.'], 422);
        }

        $days = [];
        for ($date = $from->copy(); $date->lte($to); $date->addDay()) {
            $key = $date->toDateString();
            $days[$key] = [
                'date' => $key,
                'grossEarningsInr' => 0.0,
                'adminCommissionInr' => 0.0,
                'netEarningsInr' => 0.0,
                'paidFromEarningsInr' => 0.0,
                'pendingPayoutInr' => 0.0,
                'processingPayoutInr' => 0.0,
                'availableBalanceInr' => 0.0,
                'payoutsCreatedInr' => 0.0,
                'payoutsSettledInr' => 0.0,
                'earningTransactions' => 0,
                'payoutsCreatedCount' => 0,
                'payoutsSettledCount' => 0,
                'status' => '—',
            ];
        }

        $totals = [
            'grossEarningsInr' => 0.0,
            'adminCommissionInr' => 0.0,
            'netEarningsInr' => 0.0,
            'paidFromEarningsInr' => 0.0,
            'pendingPayoutInr' => 0.0,
            'availableBalanceInr' => 0.0,
            'payoutsCreatedInr' => 0.0,
            'payoutsSettledInr' => 0.0,
        ];
        $women = User::query()->where('gender', 'Woman')->orderBy('id')->get();
        foreach ($women as $woman) {
            $earnings = CoinBilling::earningsPayload($woman, true);
            $withdrawals = WithdrawalRequest::query()
                ->where('user_id', $woman->id)
                ->orderBy('id')
                ->get();
            $balances = $this->buildDailySettlementBalances($earnings['days'] ?? [], $withdrawals);
            $totals['pendingPayoutInr'] += (float) ($earnings['pendingWithdrawInr'] ?? 0);
            $totals['availableBalanceInr'] += (float) ($earnings['availableInr'] ?? 0);

            foreach ($earnings['days'] ?? [] as $earningDay) {
                $date = (string) ($earningDay['date'] ?? '');
                if (! isset($days[$date])) {
                    continue;
                }
                $balance = $balances[$date] ?? [];
                $days[$date]['grossEarningsInr'] += (float) ($earningDay['gross'] ?? 0);
                $days[$date]['adminCommissionInr'] += (float) ($earningDay['adminCommission'] ?? 0);
                $days[$date]['netEarningsInr'] += (float) ($earningDay['total'] ?? 0);
                $days[$date]['earningTransactions'] += (int) ($earningDay['count'] ?? 0);
                $days[$date]['paidFromEarningsInr'] += ((int) ($balance['paidPaise'] ?? 0)) / 100;
                $days[$date]['pendingPayoutInr'] += ((int) ($balance['pendingPaise'] ?? 0)) / 100;
                $days[$date]['processingPayoutInr'] += ((int) ($balance['processingPaise'] ?? 0)) / 100;
                $days[$date]['availableBalanceInr'] += ((int) ($balance['availablePaise'] ?? 0)) / 100;
            }

            foreach ($withdrawals as $withdrawal) {
                $amount = round((float) $withdrawal->amount, 2);
                $createdDate = optional($withdrawal->created_at)?->timezone($tz)->toDateString();
                $settledDate = optional($withdrawal->processed_at)?->timezone($tz)->toDateString();
                if ($createdDate && isset($days[$createdDate])) {
                    $days[$createdDate]['payoutsCreatedInr'] += $amount;
                    $days[$createdDate]['payoutsCreatedCount']++;
                }
                if ($withdrawal->status === 'paid' && $settledDate && isset($days[$settledDate])) {
                    $days[$settledDate]['payoutsSettledInr'] += $amount;
                    $days[$settledDate]['payoutsSettledCount']++;
                }
            }
        }

        foreach ($days as &$day) {
            foreach (['grossEarningsInr', 'adminCommissionInr', 'netEarningsInr', 'paidFromEarningsInr', 'pendingPayoutInr', 'processingPayoutInr', 'availableBalanceInr', 'payoutsCreatedInr', 'payoutsSettledInr'] as $field) {
                $day[$field] = round($day[$field], 2);
                if (in_array($field, ['grossEarningsInr', 'adminCommissionInr', 'netEarningsInr', 'paidFromEarningsInr', 'payoutsSettledInr', 'payoutsCreatedInr'], true)) {
                    $totals[$field] = ($totals[$field] ?? 0) + $day[$field];
                }
            }
            $day['status'] = $day['processingPayoutInr'] > 0
                ? 'Processing'
                : ($day['pendingPayoutInr'] > 0 || $day['availableBalanceInr'] > 0
                    ? 'Pending'
                    : ($day['paidFromEarningsInr'] > 0 || $day['payoutsSettledInr'] > 0 || $day['netEarningsInr'] > 0 ? 'Paid' : '—'));
        }
        unset($day);

        foreach ($totals as $key => $value) {
            $totals[$key] = round($value, 2);
        }

        $todayStart = now($tz)->startOfDay()->utc();
        $todayEnd = now($tz)->endOfDay()->utc();
        $todayRazorpayPayments = TalkPayment::query()
            ->where('status', 'paid')
            ->where('demo', false)
            ->where('currency', 'INR')
            ->where('meta->provider', 'razorpay')
            ->whereBetween('updated_at', [$todayStart, $todayEnd])
            ->selectRaw('COUNT(*) as payment_count, COALESCE(SUM(amount), 0) as amount_inr')
            ->first();

        $razorpayBalance = $this->razorpayBalance($razorpay);

        return response()->json([
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'currency' => 'INR',
            'totals' => $totals,
            'razorpayBalance' => $razorpayBalance,
            'todayRazorpayPayments' => [
                'amountInr' => round((float) ($todayRazorpayPayments->amount_inr ?? 0), 2),
                'count' => (int) ($todayRazorpayPayments->payment_count ?? 0),
                'date' => now($tz)->toDateString(),
                'currency' => 'INR',
            ],
            'days' => array_values($days),
        ]);
    }

    public function femaleEarnings(Request $request, RazorpayService $razorpay)
    {
        $search = trim((string) $request->query('search', ''));
        $query = User::query()
            ->where('gender', 'Woman')
            ->orderByRaw("CASE
                WHEN EXISTS (SELECT 1 FROM withdrawal_requests wr WHERE wr.user_id = users.id AND wr.status IN ('pending', 'approved', 'processing') AND wr.amount > 0) THEN 0
                WHEN EXISTS (SELECT 1 FROM talk_usages tu WHERE tu.peer_id = users.id AND tu.status IN ('ended', 'active', 'missed') AND (tu.messages_sent > 0 OR tu.duration_seconds > 0)) THEN 1
                ELSE 2
            END")
            ->orderByDesc('id');
        if ($search !== '') {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $search).'%';
            $query->where(function ($q) use ($search, $like) {
                if (ctype_digit($search)) {
                    $q->where('id', (int) $search);
                }
                $q->orWhere('name', 'like', $like)
                    ->orWhere('display_name', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('phone', 'like', $like);
            });
        }

        $page = max(1, (int) $request->query('page', 1));
        $perPage = min(100, max(10, (int) $request->query('perPage', 50)));
        $users = $query->paginate($perPage, ['*'], 'page', $page);
        $rows = $users->getCollection()->map(function (User $user) {
            $earnings = CoinBilling::earningsPayload($user, true);
            $callItems = collect($earnings['items'] ?? [])
                ->filter(fn (array $item) => in_array($item['kind'] ?? '', ['audio', 'video'], true))
                ->values();
            $allPayouts = WithdrawalRequest::query()
                ->where('user_id', $user->id)
                ->orderBy('id')
                ->get();
            $history = $allPayouts->sortByDesc('id')->take(25)->values();
            $recentFirst = $allPayouts->reverse();
            $active = $recentFirst->first(fn (WithdrawalRequest $row) => in_array($row->status, ['pending', 'approved', 'processing'], true));
            $latestOutcome = $recentFirst->first(fn (WithdrawalRequest $row) => in_array($row->status, ['paid', 'failed'], true));
            $available = round((float) ($earnings['availableInr'] ?? 0), 2);
            $dailyBalances = $this->buildDailySettlementBalances($earnings['days'] ?? [], $allPayouts);
            $dailyRows = collect($earnings['days'] ?? [])->map(function (array $day) use ($dailyBalances) {
                $balance = $dailyBalances[$day['date'] ?? ''] ?? [];

                return array_merge($day, [
                    'paidFromEarningsInr' => round(((int) ($balance['paidPaise'] ?? 0)) / 100, 2),
                    'pendingPayoutInr' => round(((int) ($balance['pendingPaise'] ?? 0)) / 100, 2),
                    'processingPayoutInr' => round(((int) ($balance['processingPaise'] ?? 0)) / 100, 2),
                    'availableBalanceInr' => round(((int) ($balance['availablePaise'] ?? 0)) / 100, 2),
                ]);
            })->values();
            $status = $active
                ? ($active->status === 'processing' ? 'Processing' : 'Pending')
                : ($latestOutcome?->status === 'paid' ? ($available >= 1 ? 'Partially paid' : 'Paid')
                    : ($latestOutcome?->status === 'failed' && $available > 0 ? 'Failed' : 'Pending'));

            return [
                'id' => (string) $user->id,
                'name' => $user->display_name ?: $user->name,
                'email' => $user->email,
                'phone' => trim(($user->phone_code ?: '').' '.($user->phone ?: '')) ?: null,
                'totalEarningsInr' => round((float) ($earnings['grossRevenueInr'] ?? 0), 2),
                'netEarningsInr' => round((float) ($earnings['totalEarningsInr'] ?? 0), 2),
                'totalCallEarningsInr' => round($callItems->sum('gross'), 2),
                'adminCommissionInr' => round((float) ($earnings['adminCommissionInr'] ?? 0), 2),
                'netCallEarningsInr' => round($callItems->sum('amount'), 2),
                'totalNetEarningsInr' => round((float) ($earnings['totalEarningsInr'] ?? 0), 2),
                'previouslyPaidInr' => round((float) ($earnings['transferredInr'] ?? 0), 2),
                'pendingPayoutInr' => round((float) ($earnings['pendingWithdrawInr'] ?? 0), 2),
                'processingPayoutInr' => round((float) $allPayouts->where('status', 'processing')->sum('amount'), 2),
                'lastPayoutAt' => $recentFirst->firstWhere('status', 'paid')?->processed_at?->toIso8601String(),
                'activeWithdrawal' => $active !== null,
                'payoutVerificationRequired' => AppSetting::payoutVideoVerificationEnabled() && ! CoinBilling::payoutVerified($user),
                'availableBalanceInr' => $available,
                'payoutStatus' => $status,
                'bank' => [
                    'legalName' => $user->legal_name,
                    'bankName' => $user->bank_name,
                    'accountLast4' => $user->account_number ? substr((string) $user->account_number, -4) : null,
                    'ifsc' => $user->ifsc,
                ],
                'callTransactions' => $callItems->all(),
                'dailyEarnings' => $dailyRows->all(),
                'payoutHistory' => $history->map(function (WithdrawalRequest $row) {
                    $summary = $row->toArraySummary();
                    unset($summary['bank']);

                    return $summary;
                })->all(),
            ];
        });

        return response()->json([
            'users' => $rows,
            'total' => $users->total(),
            'page' => $users->currentPage(),
            'perPage' => $users->perPage(),
            'lastPage' => $users->lastPage(),
            'payoutsEnabled' => $razorpay->payoutsEnabled(),
            'currency' => 'INR',
        ]);
    }

    public function payFemaleEarnings(Request $request, int $id, RazorpayService $razorpay)
    {
        $validator = Validator::make($request->all(), [
            'amount' => ['required', 'numeric', 'min:1', 'decimal:0,2'],
            'requestId' => 'nullable|uuid',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Enter an amount of at least ₹1 with up to two decimal places.', 'errors' => $validator->errors()], 422);
        }
        $validated = $validator->validated();
        $amountPaise = (int) round((float) $validated['amount'] * 100);
        $requestId = $validated['requestId'] ?? (string) Str::uuid();
        if ($amountPaise < 100) {
            return response()->json(['message' => 'Payout amount must be at least ₹1.'], 422);
        }

        $created = DB::transaction(function () use ($id, $amountPaise, $requestId, $razorpay) {
            $user = User::query()->lockForUpdate()->findOrFail($id);
            if (! CoinBilling::isWoman($user)) {
                abort(404);
            }
            $previous = WithdrawalRequest::query()->where('idempotency_key', $requestId)->first();
            if ($previous) {
                abort_unless((int) $previous->user_id === $id && $previous->gateway === 'razorpayx'
                    && (int) round($previous->amount * 100) === $amountPaise, 409, 'That payout request ID has already been used.');

                return ['existing' => $previous];
            }
            if (! $razorpay->payoutsEnabled()) {
                return ['error' => 'RazorpayX payouts are not configured.', 'status' => 503];
            }
            if (AppSetting::payoutVideoVerificationEnabled() && ! CoinBilling::payoutVerified($user)) {
                return ['error' => 'Complete the required payout verification before sending funds.', 'status' => 422];
            }

            $active = WithdrawalRequest::query()
                ->where('user_id', $user->id)
                ->whereIn('status', ['pending', 'approved', 'processing'])
                ->lockForUpdate()
                ->exists();
            if ($active) {
                return ['error' => 'This user already has a pending or processing payout. Refresh the payout status before trying again.', 'status' => 409];
            }

            $earnings = CoinBilling::earningsPayload($user, true);
            $availablePaise = (int) round(((float) ($earnings['availableInr'] ?? 0)) * 100);
            if ($amountPaise > $availablePaise) {
                return ['error' => 'Payout amount exceeds the current available earnings balance.', 'status' => 422];
            }
            $withdrawalHistory = WithdrawalRequest::query()
                ->where('user_id', $user->id)
                ->orderBy('id')
                ->get();
            $settlementAllocations = $this->allocatePayoutByDay(
                $this->buildDailySettlementBalances($earnings['days'] ?? [], $withdrawalHistory),
                $amountPaise
            );
            if ($settlementAllocations === []) {
                return ['error' => 'Daily settlement balances could not cover this amount. Refresh the earnings page and try a lower amount.', 'status' => 422];
            }
            if (! filled($user->legal_name ?: $user->name)
                || ! filled($user->email)
                || ! filled($user->account_number)
                || ! filled($user->ifsc)
                || ! preg_match('/^[A-Z]{4}0[A-Z0-9]{6}$/i', (string) $user->ifsc)) {
                return ['error' => 'Complete and verify this user’s bank account name, account number, IFSC and email before paying.', 'status' => 422];
            }

            $reference = 'IXOYA-W-'.Str::upper(Str::random(12));
            $row = WithdrawalRequest::create([
                'user_id' => $user->id,
                'amount' => $amountPaise / 100,
                'status' => 'processing',
                'gateway' => 'razorpayx',
                'gateway_reference_id' => $reference,
                'idempotency_key' => $requestId,
                'gateway_status' => 'created',
                'gateway_updated_at' => now(),
                'bank_snapshot' => [
                    'legalName' => $user->legal_name ?: $user->name,
                    'bankName' => $user->bank_name,
                    'accountNumber' => $user->account_number,
                    'ifsc' => strtoupper((string) $user->ifsc),
                ],
                'settlement_allocations' => $settlementAllocations,
                'note' => 'Admin earnings payout '.$reference,
                'admin_note' => 'RazorpayX payout initiated by admin.',
            ]);

            return ['row' => $row, 'user' => $user, 'reference' => $reference];
        }, 3);

        if (isset($created['error'])) {
            return response()->json(['message' => $created['error']], $created['status']);
        }
        if (isset($created['existing'])) {
            return response()->json([
                'message' => 'This payout request was already recorded.',
                'payout' => $created['existing']->toArraySummary(),
            ]);
        }
        CoinBilling::forgetAdminMoneyCaches();

        /** @var WithdrawalRequest $row */
        $row = $created['row'];
        /** @var User $user */
        $user = $created['user'];
        try {
            $payout = $razorpay->createBankPayout(
                $amountPaise,
                (string) $row->idempotency_key,
                [
                    'name' => $user->legal_name ?: $user->name,
                    'ifsc' => (string) $user->ifsc,
                    'account_number' => (string) $user->account_number,
                ],
                [
                    'name' => $user->legal_name ?: $user->name,
                    'email' => (string) $user->email,
                    'phone' => trim(($user->phone_code ?: '').($user->phone ?: '')),
                ],
                $created['reference']
            );
            DB::transaction(function () use ($row, $payout) {
                $current = WithdrawalRequest::query()->lockForUpdate()->findOrFail($row->id);
                if (in_array($current->status, ['paid', 'failed'], true)) {
                    return;
                }
                $current->gateway_payout_id = $payout['id'] ?? $current->gateway_payout_id;
                $current->gateway_status = (string) ($payout['status'] ?? 'unknown');
                $current->utr = $payout['utr'] ?? $current->utr;
                $current->failure_reason = $payout['failure_reason'] ?? null;
                $current->status = $this->mapRazorpayXPayoutStatus((string) ($payout['status'] ?? 'processing'));
                $current->processed_at = in_array($current->status, ['paid', 'failed'], true) ? now() : null;
                $current->gateway_updated_at = now();
                $current->save();
            }, 3);
            CoinBilling::forgetAdminMoneyCaches();
        } catch (Throwable $e) {
            // Timeouts/5xx can happen after the gateway created a payout; keep the
            // row reserved and require webhook reconciliation to avoid a duplicate transfer.
            $knownFailure = in_array($e->getCode(), [400, 401, 403, 404, 422], true);
            $status = DB::transaction(function () use ($row, $knownFailure) {
                $current = WithdrawalRequest::query()->lockForUpdate()->findOrFail($row->id);
                if (in_array($current->status, ['paid', 'failed'], true)) {
                    return $current->status;
                }
                if ($knownFailure) {
                    $current->status = 'failed';
                    $current->gateway_status = 'failed';
                    $current->failure_reason = 'RazorpayX rejected the payout request.';
                    $current->processed_at = now();
                } else {
                    $current->gateway_status = 'outcome_unknown';
                    $current->failure_reason = 'Gateway response was not confirmed. Awaiting payout webhook before retry.';
                }
                $current->gateway_updated_at = now();
                $current->save();

                return $current->status;
            }, 3);
            CoinBilling::forgetAdminMoneyCaches();
            Log::warning('admin_razorpayx_payout_request_failed', [
                'withdrawal_id' => $row->id,
                'user_id' => $user->id,
                'known_failure' => $knownFailure,
                'code' => $e->getCode(),
            ]);
            if ($status === 'paid') {
                return response()->json(['message' => 'RazorpayX confirmed the payout.', 'payout' => $row->fresh()->toArraySummary()], 201);
            }
            if ($status === 'failed') {
                return response()->json(['message' => 'RazorpayX rejected the payout request.', 'payout' => $row->fresh()->toArraySummary()], 502);
            }

            return response()->json([
                'message' => 'Payout submission could not be confirmed. Its amount is reserved while the gateway status is checked; do not retry until it updates.',
                'payout' => $row->fresh()->toArraySummary(),
            ], 202);
        }

        return response()->json([
            'message' => 'RazorpayX accepted the payout request.',
            'payout' => $row->fresh()->toArraySummary(),
        ], 201);
    }

    /** Record a bank transfer that the admin has already completed outside Ixoya. */
    public function recordManualFemalePayout(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'amount' => ['required', 'numeric', 'min:1', 'decimal:0,2'],
            'transferId' => ['required', 'string', 'min:4', 'max:80', 'regex:/^[A-Za-z0-9][A-Za-z0-9._\/: -]*$/', 'unique:withdrawal_requests,gateway_payout_id'],
            'confirmed' => ['required', 'accepted'],
        ]);
        if ($validator->fails()) {
            return response()->json([
                'message' => 'Enter a valid amount and unique bank transfer ID, then confirm the transfer is complete.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $data = $validator->validated();
        $amountPaise = (int) round((float) $data['amount'] * 100);
        $transferId = trim((string) $data['transferId']);
        if ($amountPaise < 100) {
            return response()->json(['message' => 'Payout amount must be at least ₹1.'], 422);
        }

        try {
            $created = DB::transaction(function () use ($id, $amountPaise, $transferId) {
                $user = User::query()->lockForUpdate()->findOrFail($id);
                if (! CoinBilling::isWoman($user)) {
                    abort(404);
                }

                $active = WithdrawalRequest::query()
                    ->where('user_id', $user->id)
                    ->whereIn('status', ['pending', 'approved', 'processing'])
                    ->lockForUpdate()
                    ->exists();
                if ($active) {
                    return ['error' => 'This user already has a pending or processing payout. Refresh its status before recording a manual transfer.', 'status' => 409];
                }

                $earnings = CoinBilling::earningsPayload($user, true);
                $availablePaise = (int) round(((float) ($earnings['availableInr'] ?? 0)) * 100);
                if ($amountPaise > $availablePaise) {
                    return ['error' => 'Payout amount exceeds the current available earnings balance.', 'status' => 422];
                }
                $withdrawalHistory = WithdrawalRequest::query()
                    ->where('user_id', $user->id)
                    ->orderBy('id')
                    ->get();
                $settlementAllocations = $this->allocatePayoutByDay(
                    $this->buildDailySettlementBalances($earnings['days'] ?? [], $withdrawalHistory),
                    $amountPaise
                );
                if ($settlementAllocations === []) {
                    return ['error' => 'Daily settlement balances could not cover this amount. Refresh the page and try a lower amount.', 'status' => 422];
                }

                $reference = 'IXOYA-MANUAL-'.Str::upper(Str::random(12));
                $row = WithdrawalRequest::create([
                    'user_id' => $user->id,
                    'amount' => $amountPaise / 100,
                    'status' => 'paid',
                    'gateway' => 'manual',
                    'gateway_reference_id' => $reference,
                    'gateway_payout_id' => $transferId,
                    'idempotency_key' => (string) Str::uuid(),
                    'gateway_status' => 'paid',
                    'gateway_updated_at' => now(),
                    'bank_snapshot' => [
                        'legalName' => $user->legal_name ?: $user->name,
                        'bankName' => $user->bank_name,
                        'accountNumber' => $user->account_number,
                        'ifsc' => strtoupper((string) $user->ifsc),
                    ],
                    'settlement_allocations' => $settlementAllocations,
                    'note' => 'Manual bank transfer '.$transferId,
                    'admin_note' => 'Admin confirmed external bank transfer as complete.',
                    'processed_at' => now(),
                ]);

                return ['row' => $row, 'user' => $user];
            }, 3);
        } catch (QueryException $exception) {
            if (in_array((string) $exception->getCode(), ['23000', '23505'], true)) {
                return response()->json(['message' => 'This bank transfer ID has already been recorded.'], 422);
            }
            throw $exception;
        }

        if (isset($created['error'])) {
            return response()->json(['message' => $created['error']], $created['status']);
        }

        CoinBilling::forgetAdminMoneyCaches();
        Log::info('admin_manual_female_payout_recorded', [
            'withdrawal_id' => $created['row']->id,
            'user_id' => $created['user']->id,
            'amount' => $created['row']->amount,
            'transfer_id' => $transferId,
        ]);

        return response()->json([
            'message' => 'Manual bank transfer recorded as paid. Ixoya did not send the transfer.',
            'payout' => $created['row']->fresh()->toArraySummary(),
        ], 201);
    }

    public function razorpayXPayoutWebhook(Request $request, RazorpayService $razorpay)
    {
        $raw = $request->getContent();
        $signature = (string) $request->header('X-Razorpay-Signature');
        if (! $razorpay->verifyRazorpayXWebhookSignature($raw, $signature)) {
            return response()->json(['message' => 'Invalid webhook signature.'], 401);
        }

        $event = json_decode($raw, true);
        $payout = data_get($event, 'payload.payout.entity');
        if (! is_array($payout) || ! filled($payout['id'] ?? null)) {
            return response()->json(['message' => 'Payout entity is missing.'], 400);
        }
        $nextStatus = $this->mapRazorpayXPayoutStatus((string) ($payout['status'] ?? 'processing'));
        $changed = DB::transaction(function () use ($payout, $nextStatus) {
            $row = WithdrawalRequest::query()->where('gateway', 'razorpayx')
                ->where(function ($query) use ($payout) {
                    $query->where('gateway_payout_id', $payout['id']);
                    if (filled($payout['reference_id'] ?? null)) {
                        $query->orWhere(fn ($candidate) => $candidate->whereNull('gateway_payout_id')
                            ->where('gateway_reference_id', $payout['reference_id']));
                    }
                })->lockForUpdate()->first();
            if (! $row) {
                return false;
            }
            // Allow paid → failed when RazorpayX later reports reversed/failed so balances restore.
            $gatewayRaw = strtolower((string) ($payout['status'] ?? ''));
            $isPostPaidReverse = $row->status === 'paid'
                && in_array($gatewayRaw, ['reversed', 'failed', 'rejected', 'cancelled'], true);
            if (in_array($row->status, ['paid', 'failed'], true) && ! $isPostPaidReverse) {
                return false;
            }
            $row->gateway_payout_id = $payout['id'];
            $row->status = $nextStatus;
            $row->gateway_status = (string) ($payout['status'] ?? 'unknown');
            $row->utr = $isPostPaidReverse ? null : ($payout['utr'] ?? $row->utr);
            $row->failure_reason = $payout['failure_reason'] ?? data_get($payout, 'error.description')
                ?: ($isPostPaidReverse ? 'Payout reversed by payment provider.' : $row->failure_reason);
            $row->gateway_updated_at = now();
            $row->processed_at = in_array($nextStatus, ['paid', 'failed'], true) ? now() : null;
            $row->save();

            return true;
        }, 3);
        if ($changed) {
            CoinBilling::forgetAdminMoneyCaches();
        }

        return response()->json(['received' => true]);
    }

    public function refreshFemalePayout(int $id, RazorpayService $razorpay)
    {
        $row = WithdrawalRequest::query()->where('gateway', 'razorpayx')->findOrFail($id);
        if (! filled($row->gateway_payout_id)) {
            return response()->json(['message' => 'RazorpayX has not returned a payout ID yet. Keep this payout reserved and wait for its webhook.'], 409);
        }

        try {
            $payout = $razorpay->getRazorpayXPayout((string) $row->gateway_payout_id);
        } catch (Throwable $e) {
            return response()->json(['message' => $e->getMessage()], $e->getCode() >= 400 && $e->getCode() < 600 ? $e->getCode() : 502);
        }

        DB::transaction(function () use ($row, $payout) {
            $current = WithdrawalRequest::query()->lockForUpdate()->findOrFail($row->id);
            $gatewayRaw = strtolower((string) ($payout['status'] ?? ''));
            $nextStatus = $this->mapRazorpayXPayoutStatus((string) ($payout['status'] ?? 'processing'));
            $isPostPaidReverse = $current->status === 'paid'
                && in_array($gatewayRaw, ['reversed', 'failed', 'rejected', 'cancelled'], true);
            if (! in_array($current->status, ['paid', 'failed'], true) || $isPostPaidReverse) {
                $current->gateway_status = (string) ($payout['status'] ?? 'unknown');
                $current->utr = $isPostPaidReverse ? null : ($payout['utr'] ?? $current->utr);
                $current->failure_reason = $payout['failure_reason'] ?? data_get($payout, 'error.description')
                    ?: ($isPostPaidReverse ? 'Payout reversed by payment provider.' : $current->failure_reason);
                $current->status = $nextStatus;
                $current->processed_at = in_array($current->status, ['paid', 'failed'], true) ? now() : null;
                $current->gateway_updated_at = now();
                $current->save();
            }
        });
        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => 'Payout status refreshed from RazorpayX.',
            'payout' => $row->fresh()->toArraySummary(),
        ]);
    }

    private function mapRazorpayXPayoutStatus(string $status): string
    {
        return match (strtolower($status)) {
            'processed' => 'paid',
            'failed', 'reversed', 'rejected', 'cancelled' => 'failed',
            default => 'processing',
        };
    }

    public function withdrawalSettings()
    {
        return response()->json([
            'minWithdrawInr' => CoinBilling::minWithdrawInr(),
            'cameraPreviewVisibility' => AppSetting::cameraPreviewVisibility(),
            'payoutVideoVerificationEnabled' => AppSetting::payoutVideoVerificationEnabled(),
        ]);
    }

    public function memberPayoutVerification(int $id)
    {
        $user = User::findOrFail($id);
        $latest = WithdrawalRequest::where('user_id', $id)
            ->whereNotNull('verification_video_path')->latest('id')->first();

        return response()->json([
            'payoutVerification' => $this->memberPayoutStatus($user, $latest?->status),
            'verified' => CoinBilling::payoutVerified($user),
            'reverificationRequired' => (bool) $user->payout_reverification_required,
            'withdrawal' => $latest ? [
                'id' => $latest->id,
                'status' => $latest->status,
                'verification' => $this->payoutVideo($latest),
            ] : null,
        ]);
    }

    private function latestMemberPayoutVideoStatus()
    {
        return WithdrawalRequest::query()->select('status')->whereColumn('user_id', 'users.id')
            ->whereNotNull('verification_video_path')->latest('id')->limit(1);
    }

    private function memberPayoutStatus(User $user, ?string $latestStatus): ?array
    {
        if ($latestStatus === null) {
            return null;
        }

        $status = match (true) {
            $latestStatus === 'pending' => 'pending',
            $user->payout_reverification_required => 'reverification_required',
            CoinBilling::payoutVerified($user) => 'verified',
            default => $latestStatus,
        };

        return ['hasVideo' => true, 'status' => $status];
    }

    public function requestPayoutReverification(int $id)
    {
        DB::transaction(function () use ($id) {
            $user = User::query()->lockForUpdate()->findOrFail($id);
            abort_unless(CoinBilling::payoutVerified($user) || $user->payout_reverification_required,
                422, 'Only verified members can be asked to verify again.');
            $user->payout_reverification_required = true;
            $user->save();
        });

        return $this->memberPayoutVerification($id);
    }

    private function payoutVideo(WithdrawalRequest $row): array
    {
        return [
            'digits' => $row->verification_digits,
            'url' => URL::temporarySignedRoute('admin.withdrawals.verification-video', now()->addMinutes(15), ['id' => $row->id]),
        ];
    }

    public function updateWithdrawalSettings(Request $request)
    {
        $data = $request->validate([
            'minWithdrawInr' => 'required|numeric|min:1|max:1000000|decimal:0,2',
            'cameraPreviewVisibility' => 'sometimes|required|integer|min:0|max:100',
            'payoutVideoVerificationEnabled' => 'sometimes|required|boolean',
        ]);
        $settings = ['min_withdraw_inr' => $data['minWithdrawInr']];
        if (array_key_exists('cameraPreviewVisibility', $data)) {
            $settings['camera_preview_visibility'] = $data['cameraPreviewVisibility'];
        }
        if (array_key_exists('payoutVideoVerificationEnabled', $data)) {
            $settings['payout_video_verification_enabled'] = (int) $data['payoutVideoVerificationEnabled'];
        }
        AppSetting::putMany($settings);

        return $this->withdrawalSettings();
    }

    public function withdrawals(Request $request)
    {
        $status = trim((string) $request->query('status', 'pending'));
        $query = WithdrawalRequest::query()
            ->with(['user']);

        if ($status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }

        $page = null;
        if ($request->has('perPage')) {
            $filters = $request->validate([
                'perPage' => 'required|integer|in:10,25,50,100',
                'page' => 'integer|min:1',
                'search' => 'nullable|string|max:120',
                'from' => 'nullable|date_format:Y-m-d',
                'to' => 'nullable|date_format:Y-m-d',
                'sort' => 'nullable|in:requested,amount,id',
                'direction' => 'nullable|in:asc,desc',
            ]);
            $search = trim($filters['search'] ?? '');
            if ($search !== '') {
                $term = '%'.$search.'%';
                $query->where(function ($builder) use ($search, $term) {
                    $builder->whereHas('user', function ($user) use ($term) {
                        $user->where('name', 'like', $term)->orWhere('display_name', 'like', $term)
                            ->orWhere('email', 'like', $term)->orWhere('phone', 'like', $term);
                    });
                    if (ctype_digit(ltrim($search, '#'))) {
                        $builder->orWhere('id', (int) ltrim($search, '#'))
                            ->orWhere('user_id', (int) ltrim($search, '#'));
                    }
                });
            }
            if (! empty($filters['from'])) {
                $query->where('created_at', '>=', $filters['from'].' 00:00:00');
            }
            if (! empty($filters['to'])) {
                $query->where('created_at', '<', Carbon::parse($filters['to'])->addDay()->toDateString());
            }
            $column = ['requested' => 'created_at', 'amount' => 'amount', 'id' => 'id'][$filters['sort'] ?? 'requested'];
            $direction = $filters['direction'] ?? 'desc';
            $page = $query->orderBy($column, $direction)->orderBy('id', $direction)->paginate((int) $filters['perPage']);
        }

        $rows = ($page ? $page->getCollection() : $query->latest('id')->limit(200)->get())->map(function (WithdrawalRequest $row) use ($page) {
            $user = $row->user;
            $summary = $row->toArraySummary();
            if ($row->verification_video_path) {
                $summary['verification'] = $this->payoutVideo($row);
                $summary['payoutVerified'] = $user && CoinBilling::payoutVerified($user);
                $summary['reverificationRequired'] = (bool) $user?->payout_reverification_required;
            }
            $summary['user'] = $user ? [
                'id' => (string) $user->id,
                'name' => $user->display_name ?: $user->name,
                'email' => $user->email,
                'phone' => trim(($user->phone_code ?: '').' '.($user->phone ?: '')) ?: null,
                'gender' => $user->gender,
                'legalName' => $user->legal_name,
                'bankName' => $user->bank_name,
                'accountNumber' => $user->account_number,
                'ifsc' => $user->ifsc,
            ] : null;
            if ($page) {
                if ($user) {
                    $summary['user']['photo'] = $user->publicPhotoUrls()[0] ?? null;
                }
                $summary['approvedAt'] = $row->status === 'approved' ? $row->updated_at?->toIso8601String() : null;
                $summary['paidAt'] = $row->status === 'paid' ? $summary['processedAt'] : null;
            }

            return $summary;
        });

        $response = [
            'withdrawals' => $rows,
            'total' => $page?->total() ?? $rows->count(),
            'pendingCount' => WithdrawalRequest::whereIn('status', ['pending', 'approved', 'processing'])->count(),
        ];
        if ($page) {
            $response['page'] = $page->currentPage();
            $response['lastPage'] = $page->lastPage();
            $response['statusTotals'] = WithdrawalRequest::query()
                ->selectRaw('status, COUNT(*) AS count, SUM(amount) AS amount')
                ->groupBy('status')->get()->keyBy('status');
        }

        return response()->json($response);
    }

    public function withdrawalVerificationVideo(int $id)
    {
        $row = WithdrawalRequest::findOrFail($id);
        $disk = Storage::disk('local');
        abort_unless($row->verification_video_path && $disk->exists($row->verification_video_path), 404);

        return response()->file($disk->path($row->verification_video_path), [
            'Cache-Control' => 'no-store',
            'Referrer-Policy' => 'no-referrer',
        ])->setPrivate();
    }

    public function updateWithdrawal(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'status' => 'required|in:pending,approved,paid,rejected,cancelled',
            'expectedStatus' => 'sometimes|required|in:pending,approved',
            'adminNote' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid withdrawal update.', 'errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();
        $withdrawal = WithdrawalRequest::findOrFail($id);
        $row = DB::transaction(function () use ($withdrawal, $data) {
            $user = User::query()->lockForUpdate()->find($withdrawal->user_id);
            $row = WithdrawalRequest::query()->lockForUpdate()->findOrFail($withdrawal->id);
            abort_if(isset($data['expectedStatus']) && $data['expectedStatus'] !== $row->status,
                409, 'The withdrawal status changed. Reopen the review before continuing.');
            abort_if($row->gateway === 'razorpayx' || $row->status === 'processing', 409,
                'RazorpayX payout status is controlled by the gateway. Wait for its webhook before taking another action.');
            $status = $data['status'];
            $approvesVideo = $row->verification_video_path && $row->status === 'pending' && $status === 'approved';
            $rejectsVideo = $row->verification_video_path && in_array($row->status, ['pending', 'approved'], true)
                && $status === 'rejected';
            if ($row->verification_video_path) {
                abort_if($status === 'pending' && $row->status !== 'pending', 422, 'A closed video review cannot be reopened.');
                abort_if($status === 'approved' && ! in_array($row->status, ['pending', 'approved'], true), 422,
                    'Only an open video review can be approved.');
                abort_if($status === 'paid' && ! in_array($row->status, ['approved', 'paid'], true), 422,
                    'Approve the verification before marking the withdrawal paid.');
                abort_if($status === 'rejected' && $row->status === 'paid', 422,
                    'Request reverification separately after the withdrawal has been paid.');
            }

            $row->status = $status;
            if (array_key_exists('adminNote', $data)) {
                $row->admin_note = $data['adminNote'];
            }
            if (in_array($status, ['paid', 'rejected', 'cancelled'], true)) {
                $row->processed_at = now();
            } elseif ($status === 'pending') {
                $row->processed_at = null;
            }
            $row->save();
            if ($user && ($approvesVideo || $rejectsVideo)) {
                $linked = Verification::query()
                    ->where('user_id', $user->id)
                    ->where('status', 'pending')
                    ->where(function ($query) use ($row) {
                        $query->where('source', GenderVerificationService::SOURCE_WITHDRAWAL)
                            ->orWhere('meta->challengeId', $row->verification_challenge);
                    })
                    ->latest('id')
                    ->first();
                if ($approvesVideo) {
                    GenderVerificationService::markApproved($user, $linked, 'withdrawal-review');
                } else {
                    GenderVerificationService::markRejected(
                        $user,
                        $linked,
                        $data['adminNote'] ?? 'Payout verification rejected',
                        'withdrawal-review'
                    );
                }
            }

            return $row;
        });
        CoinBilling::forgetAdminMoneyCaches();

        $summary = $row->fresh()->toArraySummary();
        $user = $row->user;
        $summary['user'] = $user ? [
            'id' => (string) $user->id,
            'name' => $user->display_name ?: $user->name,
            'email' => $user->email,
        ] : null;

        return response()->json([
            'message' => 'Withdrawal updated.',
            'withdrawal' => $summary,
        ]);
    }

    /** List conversations for a member (superadmin chat oversight). */
    public function userChats(int $id)
    {
        $user = User::findOrFail($id);

        $conversations = Conversation::with(['userOne', 'userTwo', 'messages' => function ($q) {
            $q->latest('id')->limit(1);
        }])
            ->where(function ($q) use ($id) {
                $q->where('user_one_id', $id)->orWhere('user_two_id', $id);
            })
            ->orderByDesc('last_message_at')
            ->limit(100)
            ->get()
            ->map(function (Conversation $c) use ($id) {
                $other = $c->otherUser((int) $id);
                $last = $c->messages->first();
                $messageCount = Message::where('conversation_id', $c->id)->count();

                return [
                    'id' => $c->id,
                    'peer' => [
                        'id' => (string) $other->id,
                        'name' => $other->display_name ?: $other->name,
                        'email' => $other->email,
                        'photo' => $other->publicPhotoUrls()[0] ?? null,
                        'gender' => $other->gender,
                        'city' => $other->city ?: $other->district,
                    ],
                    'messageCount' => $messageCount,
                    'lastMessage' => $last ? [
                        'text' => $last->body,
                        'time' => optional($last->created_at)->format('Y-m-d H:i'),
                        'fromId' => (string) $last->sender_id,
                        'type' => $last->type ?: 'text',
                    ] : null,
                    'lastMessageAt' => optional($c->last_message_at)->toIso8601String(),
                ];
            })
            ->values();

        return response()->json([
            'user' => [
                'id' => (string) $user->id,
                'name' => $user->display_name ?: $user->name,
                'email' => $user->email,
            ],
            'conversations' => $conversations,
            'total' => $conversations->count(),
        ]);
    }

    /** Full message thread for a member conversation. */
    public function userChatThread(int $id, int $conversationId)
    {
        $user = User::findOrFail($id);
        $conversation = Conversation::with(['userOne', 'userTwo', 'messages' => function ($q) {
            $q->orderBy('id');
        }])->findOrFail($conversationId);

        if (! in_array((int) $id, [(int) $conversation->user_one_id, (int) $conversation->user_two_id], true)) {
            return response()->json(['message' => 'Conversation does not belong to this member.'], 404);
        }

        $other = $conversation->otherUser((int) $id);
        $messages = $conversation->messages->map(function (Message $m) use ($id) {
            return [
                'id' => $m->id,
                'from' => (int) $m->sender_id === (int) $id ? 'member' : 'peer',
                'senderId' => (string) $m->sender_id,
                'type' => $m->type ?: 'text',
                'text' => $m->body,
                'time' => optional($m->created_at)->format('Y-m-d H:i:s'),
                'isRead' => (bool) $m->is_read,
                'meta' => is_array($m->meta) ? $m->meta : null,
            ];
        })->values();

        return response()->json([
            'user' => [
                'id' => (string) $user->id,
                'name' => $user->display_name ?: $user->name,
            ],
            'conversation' => [
                'id' => $conversation->id,
                'peer' => [
                    'id' => (string) $other->id,
                    'name' => $other->display_name ?: $other->name,
                    'email' => $other->email,
                    'photo' => $other->publicPhotoUrls()[0] ?? null,
                ],
                'messages' => $messages,
                'messageCount' => $messages->count(),
            ],
        ]);
    }

    private function normalizeMemberStatus(string $status): ?string
    {
        $s = strtolower(trim($status));
        if (in_array($s, ['block', 'blocked', 'suspend', 'suspended'], true)) {
            return 'suspended';
        }
        if (in_array($s, ['active', 'restore', 'restored', 'unblock', 'unblocked'], true)) {
            return 'active';
        }
        if (in_array($s, ['deactivated', 'deactivate'], true)) {
            return 'deactivated';
        }

        return null;
    }

    public function popups(Request $request)
    {
        $query = PopupNotification::query()->with('users:id');
        $page = null;
        if ($request->has('perPage')) {
            $data = $request->validate([
                'perPage' => 'required|integer|in:10,25,50,100',
                'page' => 'integer|min:1',
                'q' => 'nullable|string|max:100',
                'status' => 'nullable|in:all,enabled,disabled',
                'from' => 'nullable|date_format:Y-m-d',
                'to' => 'nullable|date_format:Y-m-d',
                'sort' => 'nullable|in:newest,oldest',
            ]);
            if (in_array($data['status'] ?? 'all', ['enabled', 'disabled'], true)) {
                $query->where('is_active', $data['status'] === 'enabled');
            }
            if (! empty($data['q'])) {
                $query->where('title', 'like', '%'.$data['q'].'%');
            }
            if (! empty($data['from'])) {
                $query->whereDate('ends_at', '>=', $data['from']);
            }
            if (! empty($data['to'])) {
                $query->whereDate('starts_at', '<=', $data['to']);
            }
            $page = $query->orderBy('id', ($data['sort'] ?? '') === 'oldest' ? 'asc' : 'desc')
                ->paginate((int) $data['perPage']);
        }
        $rows = ($page ? $page->getCollection() : $query->latest('id')->limit(200)->get())
            ->map(fn (PopupNotification $p) => $p->toAdminArray())
            ->values();

        return response()->json([
            'notifications' => $rows,
            'total' => $page?->total() ?? $rows->count(),
            ...($page ? ['page' => $page->currentPage(), 'lastPage' => $page->lastPage()] : []),
        ]);
    }

    public function storePopup(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'title' => 'required|string|max:160',
            'body' => 'required|string|max:4000',
            'startsAt' => 'required|date',
            'endsAt' => 'required|date|after:startsAt',
            'audience' => 'required|in:all,male,female,users',
            'isActive' => 'nullable|boolean',
            ...$this->popupPresentationRules(),
            'userIds' => 'nullable|array|max:500',
            'userIds.*' => 'integer|exists:users,id',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid notification.', 'errors' => $validator->errors()], 422);
        }
        $data = $validator->validated();
        if (($data['audience'] ?? '') === 'users' && empty($data['userIds'])) {
            return response()->json(['message' => 'Select at least one user for specific targeting.'], 422);
        }

        $presentation = $this->popupPresentation($data);
        try {
            $popup = DB::transaction(function () use ($data, $presentation) {
                $popup = PopupNotification::create([
                    ...$presentation,
                    'title' => $data['title'],
                    'body' => $data['body'],
                    'starts_at' => Carbon::parse($data['startsAt']),
                    'ends_at' => Carbon::parse($data['endsAt']),
                    'audience' => $data['audience'],
                    'is_active' => array_key_exists('isActive', $data) ? (bool) $data['isActive'] : true,
                    'frequency' => $data['frequency'] ?? 'once',
                    'created_by' => null,
                ]);
                if ($data['audience'] === 'users') {
                    $popup->users()->sync($data['userIds']);
                }

                return $popup;
            });
        } catch (Throwable $e) {
            report($e);

            return response()->json([
                'message' => 'Could not save notification.',
            ], 500);
        }

        return response()->json([
            'message' => 'Notification created.',
            'notification' => $popup->fresh('users')->toAdminArray(),
        ], 201);
    }

    public function updatePopup(Request $request, int $id)
    {
        $popup = PopupNotification::findOrFail($id);
        $validator = Validator::make($request->all(), [
            'title' => 'sometimes|required|string|max:160',
            'body' => 'sometimes|required|string|max:4000',
            'startsAt' => 'sometimes|required|date',
            'endsAt' => 'sometimes|required|date',
            'audience' => 'sometimes|required|in:all,male,female,users',
            'isActive' => 'nullable|boolean',
            ...$this->popupPresentationRules(),
            'userIds' => 'nullable|array|max:500',
            'userIds.*' => 'integer|exists:users,id',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid notification.', 'errors' => $validator->errors()], 422);
        }
        $data = $validator->validated();
        $starts = array_key_exists('startsAt', $data) ? Carbon::parse($data['startsAt']) : $popup->starts_at;
        $ends = array_key_exists('endsAt', $data) ? Carbon::parse($data['endsAt']) : $popup->ends_at;
        if ($ends <= $starts) {
            return response()->json(['message' => 'End time must be after start time.'], 422);
        }

        $presentation = $this->popupPresentation($data, $popup);
        if (($data['audience'] ?? $popup->audience) === 'users'
            && (array_key_exists('userIds', $data) ? empty($data['userIds']) : ! $popup->users()->exists())) {
            return response()->json(['message' => 'Select at least one user for specific targeting.'], 422);
        }

        DB::transaction(function () use ($popup, $data, $presentation, $starts, $ends) {
            $popup->fill([
                ...$presentation,
                'title' => $data['title'] ?? $popup->title,
                'body' => $data['body'] ?? $popup->body,
                'starts_at' => $starts,
                'ends_at' => $ends,
                'audience' => $data['audience'] ?? $popup->audience,
                'is_active' => array_key_exists('isActive', $data) ? (bool) $data['isActive'] : $popup->is_active,
                'frequency' => $data['frequency'] ?? $popup->frequency,
            ])->save();

            $audience = $popup->audience;
            if ($audience === 'users' && array_key_exists('userIds', $data)) {
                $popup->users()->sync(array_values(array_unique(array_map('intval', $data['userIds'] ?? []))));
            } elseif ($audience !== 'users') {
                $popup->users()->detach();
            }
        });

        return response()->json([
            'message' => 'Notification updated.',
            'notification' => $popup->fresh('users')->toAdminArray(),
        ]);
    }

    private function popupPresentationRules(): array
    {
        return [
            'name' => 'nullable|string|max:160',
            'popupType' => 'nullable|in:'.implode(',', PopupNotification::TYPES),
            'frequency' => 'nullable|in:'.implode(',', PopupNotification::FREQUENCIES),
            'frequencyValue' => 'nullable|integer|min:1|max:8760',
            'status' => 'nullable|in:'.implode(',', PopupNotification::STATUSES),
            'priority' => 'nullable|integer|min:0|max:1000',
            'imageUrl' => 'nullable|url:https,http|max:2048',
            'androidUrl' => 'nullable|url:https,http|max:2048',
            'iosUrl' => 'nullable|url:https,http|max:2048',
            'latestVersion' => ['nullable', 'string', 'max:32', 'regex:/^\d+(?:\.\d+){0,3}$/D'],
            'minVersion' => ['nullable', 'string', 'max:32', 'regex:/^\d+(?:\.\d+){0,3}$/D'],
            'releaseNotes' => 'nullable|string|max:4000',
            'buttons' => 'nullable|array|list|max:3',
            'buttons.*' => 'required|array:text,style,color,action,url,route',
            'buttons.*.text' => 'required|string|max:40',
            'buttons.*.style' => 'nullable|in:'.implode(',', PopupNotification::BUTTON_STYLES),
            'buttons.*.action' => 'required|in:'.implode(',', PopupNotification::BUTTON_ACTIONS),
            'buttons.*.color' => 'nullable|hex_color',
            'buttons.*.url' => 'nullable|url:https,http|max:2048',
            'buttons.*.route' => 'nullable|string|max:160',
            'design' => 'nullable|array:bgColor,titleColor,bodyColor,size,displayStyle,showClose,rounded,autoCloseSeconds,mandatory',
            'design.bgColor' => 'nullable|hex_color',
            'design.titleColor' => 'nullable|hex_color',
            'design.bodyColor' => 'nullable|hex_color',
            'design.size' => 'nullable|in:'.implode(',', PopupNotification::SIZES),
            'design.displayStyle' => 'nullable|in:'.implode(',', PopupNotification::DISPLAY_STYLES),
            'design.showClose' => 'nullable|boolean',
            'design.rounded' => 'nullable|boolean',
            'design.autoCloseSeconds' => 'nullable|integer|min:0|max:3600',
            'design.mandatory' => 'nullable|boolean',
            'targeting' => 'nullable|array:platforms,userType,newUserDays,verified,bankVerified,countries,cities,languages,walletMin,walletMax,appVersionMin,appVersionMax,minSupportedVersion',
            'targeting.platforms' => 'nullable|array|list|max:4',
            'targeting.platforms.*' => 'in:'.implode(',', PopupNotification::PLATFORMS),
            'targeting.userType' => 'nullable|in:all,new,existing',
            'targeting.newUserDays' => 'nullable|integer|min:1|max:3650',
            'targeting.verified' => 'nullable|boolean',
            'targeting.bankVerified' => 'nullable|boolean',
            'targeting.countries' => 'nullable|array|list|max:100',
            'targeting.cities' => 'nullable|array|list|max:100',
            'targeting.languages' => 'nullable|array|list|max:50',
            'targeting.countries.*' => 'nullable|string|max:80',
            'targeting.cities.*' => 'nullable|string|max:80',
            'targeting.languages.*' => 'nullable|string|max:80',
            'targeting.walletMin' => 'nullable|numeric|min:0',
            'targeting.walletMax' => 'nullable|numeric|min:0',
            'targeting.appVersionMin' => 'nullable|string|max:32',
            'targeting.appVersionMax' => 'nullable|string|max:32',
            'targeting.minSupportedVersion' => 'nullable|string|max:32',
        ];
    }

    private function popupPresentation(array $data, ?PopupNotification $current = null): array
    {
        $fields = collect($data)->only([
            'name', 'popupType', 'frequencyValue', 'status', 'priority', 'imageUrl', 'androidUrl',
            'iosUrl', 'latestVersion', 'minVersion', 'releaseNotes', 'buttons', 'design', 'targeting',
        ])->mapWithKeys(fn ($value, $key) => [Str::snake($key) => $value])->all();
        $type = $fields['popup_type'] ?? $current?->popup_type;
        if ($type === 'app_update' && ! filled($fields['latest_version'] ?? $current?->latest_version)) {
            throw \Illuminate\Validation\ValidationException::withMessages(['latestVersion' => 'Enter the latest app version.']);
        }

        foreach (['countries', 'cities', 'languages'] as $key) {
            if (isset($fields['targeting'][$key])) {
                $fields['targeting'][$key] = array_values(array_filter($fields['targeting'][$key], fn ($value) => filled($value)));
            }
        }

        return $fields;
    }

    public function destroyPopup(int $id)
    {
        $popup = PopupNotification::findOrFail($id);
        $popup->delete();

        return response()->json(['message' => 'Notification deleted.']);
    }
}
