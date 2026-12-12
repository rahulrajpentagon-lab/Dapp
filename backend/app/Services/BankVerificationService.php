<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BankVerificationService
{
    public const STATUS_UNVERIFIED = 'unverified';

    public const STATUS_PENDING = 'pending';

    public const STATUS_VERIFIED = 'verified';

    public const STATUS_INVALID = 'invalid';

    /** @return list<string> */
    public static function statuses(): array
    {
        return [
            self::STATUS_UNVERIFIED,
            self::STATUS_PENDING,
            self::STATUS_VERIFIED,
            self::STATUS_INVALID,
        ];
    }

    public static function status(User $user): string
    {
        $status = strtolower((string) ($user->bank_verification_status ?? self::STATUS_UNVERIFIED));

        return in_array($status, self::statuses(), true) ? $status : self::STATUS_UNVERIFIED;
    }

    public static function isVerified(User $user): bool
    {
        return self::status($user) === self::STATUS_VERIFIED;
    }

    /**
     * When bank fields change, reset verification and invalidate payout approval.
     *
     * @param  array{legal_name?: mixed, bank_name?: mixed, account_number?: mixed, ifsc?: mixed, bank_phone?: mixed}  $incoming
     */
    public static function syncOnBankChange(User $user, array $incoming, bool $submitted = true): void
    {
        if (! Schema::hasColumn('users', 'bank_verification_status')) {
            return;
        }

        $fields = ['legal_name', 'bank_name', 'account_number', 'ifsc', 'bank_phone'];
        $changed = false;
        foreach ($fields as $field) {
            if (! array_key_exists($field, $incoming)) {
                continue;
            }
            $next = trim((string) $incoming[$field]);
            $prev = trim((string) ($user->{$field} ?? ''));
            if ($next !== $prev) {
                $changed = true;
                break;
            }
        }

        if (! $changed && ! $submitted) {
            return;
        }

        $hasDetails = filled($user->legal_name)
            && filled($user->bank_name)
            && filled($user->account_number)
            && filled($user->ifsc);

        foreach ($fields as $field) {
            if (array_key_exists($field, $incoming)) {
                $user->{$field} = trim((string) $incoming[$field]);
            }
        }

        $hasDetails = filled($user->legal_name)
            && filled($user->bank_name)
            && filled($user->account_number)
            && filled($user->ifsc);

        $previous = self::status($user);
        $nextStatus = $hasDetails
            ? ($submitted ? self::STATUS_PENDING : self::STATUS_UNVERIFIED)
            : self::STATUS_UNVERIFIED;

        $user->bank_verification_status = $nextStatus;
        $user->bank_verification_remarks = $nextStatus === self::STATUS_PENDING ? null : $user->bank_verification_remarks;
        $user->bank_verified_at = null;
        $user->bank_submitted_at = $nextStatus === self::STATUS_PENDING ? now() : $user->bank_submitted_at;
        $user->payout_verified_at = null;
        $user->payout_reverification_required = true;

        self::recordHistory($user, $previous, $nextStatus, 'system', $changed ? 'Bank details updated' : 'Bank details submitted');
    }

    public static function setStatus(User $user, string $status, ?string $remarks = null, ?string $actor = null): User
    {
        $status = strtolower($status);
        abort_unless(in_array($status, self::statuses(), true), 422, 'Invalid bank verification status.');

        $previous = self::status($user);
        $user->bank_verification_status = $status;
        $user->bank_verification_remarks = $remarks;
        $user->bank_verified_at = $status === self::STATUS_VERIFIED ? now() : null;
        if ($status === self::STATUS_VERIFIED) {
            $user->payout_verified_at = now();
            $user->payout_reverification_required = false;
        } else {
            $user->payout_verified_at = null;
            $user->payout_reverification_required = true;
        }
        $user->save();
        self::recordHistory($user, $previous, $status, $actor, $remarks);

        return $user->fresh();
    }

    private static function recordHistory(User $user, string $previous, string $status, ?string $actor, ?string $remarks): void
    {
        if (! Schema::hasTable('bank_verification_histories')) {
            return;
        }

        DB::table('bank_verification_histories')->insert([
            'user_id' => $user->id,
            'status' => $status,
            'previous_status' => $previous,
            'actor' => $actor,
            'remarks' => $remarks,
            'snapshot' => json_encode([
                'legalName' => $user->legal_name,
                'bankName' => $user->bank_name,
                'accountNumber' => $user->account_number,
                'ifsc' => $user->ifsc,
            ]),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
