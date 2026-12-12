<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\BankVerificationService;
use App\Support\CoinBilling;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AdminBankVerificationController extends Controller
{
    public function index(Request $request)
    {
        abort_unless(Schema::hasColumn('users', 'bank_verification_status'), 503, 'Bank verification is not ready.');

        $status = strtolower((string) $request->query('status', 'needs_review'));
        $q = trim((string) $request->query('q', ''));
        $sort = (string) $request->query('sort', 'submitted');
        $perPage = min(100, max(10, (int) $request->query('perPage', 25)));

        $query = User::query()
            ->where('gender', 'Woman')
            ->where(function ($builder) {
                $builder->whereNotNull('account_number')->where('account_number', '!=', '');
            });

        if ($status === 'needs_review') {
            $query->where(function ($builder) {
                $builder->where('bank_verification_status', BankVerificationService::STATUS_PENDING)
                    ->orWhere(function ($inner) {
                        $inner->where('bank_verification_status', BankVerificationService::STATUS_UNVERIFIED)
                            ->orWhereNull('bank_verification_status');
                    });
            });
        } elseif ($status !== 'all' && in_array($status, BankVerificationService::statuses(), true)) {
            $query->where('bank_verification_status', $status);
        }

        if ($q !== '') {
            $query->where(function ($builder) use ($q) {
                $builder->where('name', 'like', "%{$q}%")
                    ->orWhere('email', 'like', "%{$q}%")
                    ->orWhere('legal_name', 'like', "%{$q}%")
                    ->orWhere('account_number', 'like', "%{$q}%")
                    ->orWhere('ifsc', 'like', "%{$q}%")
                    ->orWhere('id', $q);
            });
        }

        $query->orderBy(
            match ($sort) {
                'name' => 'name',
                'status' => 'bank_verification_status',
                default => 'bank_submitted_at',
            },
            $sort === 'name' ? 'asc' : 'desc'
        );

        $page = $query->paginate($perPage);

        return response()->json([
            'items' => collect($page->items())->map(fn (User $user) => $this->row($user))->values(),
            'meta' => [
                'total' => $page->total(),
                'page' => $page->currentPage(),
                'perPage' => $page->perPage(),
                'lastPage' => $page->lastPage(),
            ],
            'counts' => [
                'needs_review' => User::query()
                    ->where('gender', 'Woman')
                    ->whereNotNull('account_number')->where('account_number', '!=', '')
                    ->where(function ($builder) {
                        $builder->where('bank_verification_status', BankVerificationService::STATUS_PENDING)
                            ->orWhere('bank_verification_status', BankVerificationService::STATUS_UNVERIFIED)
                            ->orWhereNull('bank_verification_status');
                    })
                    ->count(),
                'pending' => User::query()->where('bank_verification_status', 'pending')->count(),
                'verified' => User::query()->where('bank_verification_status', 'verified')->count(),
                'invalid' => User::query()->where('bank_verification_status', 'invalid')->count(),
                'unverified' => User::query()->where('bank_verification_status', 'unverified')->count(),
            ],
        ]);
    }

    /** Queue existing bank accounts that never entered the verification workflow. */
    public function queueExisting()
    {
        abort_unless(Schema::hasColumn('users', 'bank_verification_status'), 503, 'Bank verification is not ready.');

        $users = User::query()
            ->where('gender', 'Woman')
            ->whereNotNull('account_number')->where('account_number', '!=', '')
            ->whereNotNull('ifsc')->where('ifsc', '!=', '')
            ->where(function ($builder) {
                $builder->whereNull('bank_verification_status')
                    ->orWhere('bank_verification_status', BankVerificationService::STATUS_UNVERIFIED);
            })
            ->get();

        $queued = 0;
        foreach ($users as $user) {
            $updated = BankVerificationService::setStatus(
                $user,
                BankVerificationService::STATUS_PENDING,
                'Queued for bank review',
                'admin queue'
            );
            if (blank($updated->bank_submitted_at)) {
                $updated->forceFill(['bank_submitted_at' => now()])->save();
            }
            $queued++;
        }

        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => $queued > 0
                ? "Queued {$queued} bank account(s) for verification."
                : 'No unverified bank accounts needed queuing.',
            'queued' => $queued,
        ]);
    }

    public function update(Request $request, int $id)
    {
        $data = $request->validate([
            'status' => 'required|in:pending,verified,invalid,unverified',
            'remarks' => 'nullable|string|max:500',
        ]);

        $user = User::query()->findOrFail($id);
        $actor = $request->attributes->get('admin_email') ?: 'admin API key';
        $updated = BankVerificationService::setStatus(
            $user,
            $data['status'],
            $data['remarks'] ?? null,
            is_string($actor) ? $actor : 'admin'
        );
        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => 'Bank verification updated.',
            'user' => $this->row($updated, true),
        ]);
    }

    /** @return array<string, mixed> */
    private function row(User $user, bool $fullAccount = false): array
    {
        $account = (string) ($user->account_number ?? '');
        $masked = $account === ''
            ? null
            : str_repeat('*', max(0, strlen($account) - 4)).substr($account, -4);

        $history = [];
        if (Schema::hasTable('bank_verification_histories')) {
            $history = DB::table('bank_verification_histories')
                ->where('user_id', $user->id)
                ->latest('id')
                ->limit(20)
                ->get(['status', 'previous_status', 'actor', 'remarks', 'created_at']);
        }

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'photo' => $user->photos[0] ?? null,
            'legalName' => $user->legal_name,
            'bankName' => $user->bank_name,
            'accountNumber' => $fullAccount ? $account : $masked,
            'accountNumberFull' => $fullAccount ? $account : null,
            'ifsc' => $user->ifsc,
            'status' => BankVerificationService::status($user),
            'remarks' => $user->bank_verification_remarks,
            'submittedAt' => optional($user->bank_submitted_at)?->toIso8601String(),
            'verifiedAt' => optional($user->bank_verified_at)?->toIso8601String(),
            'history' => $history,
        ];
    }
}
