<?php

namespace App\Services;

use App\Models\AppNotification;
use App\Models\AppSetting;
use App\Models\User;
use App\Models\Verification;
use App\Support\CoinBilling;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class GenderVerificationService
{
    public const SOURCE_ONBOARDING = 'onboarding';

    public const SOURCE_WITHDRAWAL = 'withdrawal';

    public const SOURCE_ADMIN = 'admin_initiated';

    public const SOURCE_ADMIN_REVERIFY = 'admin_reverification';

    public static function adminInitiatedEnabled(): bool
    {
        return (bool) AppSetting::getFloat('gender_verification_admin_enabled', 1);
    }

    public static function sourceLabel(string $source): string
    {
        return match ($source) {
            self::SOURCE_WITHDRAWAL => 'Withdrawal Verification',
            self::SOURCE_ADMIN_REVERIFY => 'Admin-Requested Re-verification',
            self::SOURCE_ADMIN => 'Admin-Initiated Verification',
            self::SOURCE_ONBOARDING => 'Onboarding Verification',
            default => 'Gender Verification',
        };
    }

    public static function isGenderVerified(User $user): bool
    {
        return (bool) $user->verified || $user->selfie_status === 'Verified';
    }

    /** Whether woman can skip payout video because gender verification already approved. */
    public static function withdrawalVideoSatisfied(User $user): bool
    {
        if ($user->payout_reverification_required) {
            return false;
        }

        return self::isGenderVerified($user) || $user->payout_verified_at !== null;
    }

    /**
     * Pending admin-initiated request the member should complete (if any).
     *
     * @return array<string, mixed>|null
     */
    public static function pendingAdminPrompt(User $user): ?array
    {
        if (! self::adminInitiatedEnabled() || ! Schema::hasTable('gender_verification_requests')) {
            return null;
        }

        if (Verification::query()->where('user_id', $user->id)->where('status', 'pending')->exists()) {
            return null;
        }

        $row = DB::table('gender_verification_requests as r')
            ->join('gender_verification_campaigns as c', 'c.id', '=', 'r.campaign_id')
            ->where('r.user_id', $user->id)
            ->where('r.status', 'pending')
            ->where('c.enabled', true)
            ->where('c.status', 'active')
            ->where(function ($query) {
                $query->whereNull('c.starts_at')->orWhere('c.starts_at', '<=', now());
            })
            ->where(function ($query) {
                $query->whereNull('c.ends_at')->orWhere('c.ends_at', '>=', now());
            })
            ->orderByDesc('r.id')
            ->select([
                'r.id as request_id',
                'r.source',
                'c.id as campaign_id',
                'c.title',
                'c.description',
                'c.mandatory',
                'c.frequency',
            ])
            ->first();

        if (! $row) {
            return null;
        }

        return [
            'requestId' => (int) $row->request_id,
            'campaignId' => (int) $row->campaign_id,
            'source' => (string) $row->source,
            'sourceLabel' => self::sourceLabel((string) $row->source),
            'title' => (string) $row->title,
            'description' => (string) ($row->description ?? ''),
            'mandatory' => (bool) $row->mandatory,
            'frequency' => (string) $row->frequency,
        ];
    }

    /**
     * @param  array<string, mixed>  $campaign
     * @param  list<int>  $memberIds
     * @return array{created:int,skipped:int,campaignId:int}
     */
    public static function createCampaign(array $campaign, array $memberIds = [], ?string $actor = null): array
    {
        abort_unless(Schema::hasTable('gender_verification_campaigns'), 503, 'Gender verification campaigns are not ready.');

        return DB::transaction(function () use ($campaign, $memberIds, $actor) {
            $id = DB::table('gender_verification_campaigns')->insertGetId([
                'title' => $campaign['title'],
                'description' => $campaign['description'] ?? null,
                'enabled' => (bool) ($campaign['enabled'] ?? true),
                'mandatory' => (bool) ($campaign['mandatory'] ?? false),
                'audience' => $campaign['audience'] ?? 'both',
                'target_mode' => $campaign['targetMode'] ?? 'unverified',
                'online_only' => (bool) ($campaign['onlineOnly'] ?? false),
                'active_only' => (bool) ($campaign['activeOnly'] ?? false),
                'all_unverified' => (bool) ($campaign['allUnverified'] ?? false),
                'member_ids' => $memberIds ? json_encode(array_values(array_unique(array_map('intval', $memberIds)))) : null,
                'frequency' => $campaign['frequency'] ?? 'until_action',
                'starts_at' => isset($campaign['startsAt']) ? Carbon::parse($campaign['startsAt']) : now(),
                'ends_at' => isset($campaign['endsAt']) ? Carbon::parse($campaign['endsAt']) : null,
                'status' => ($campaign['enabled'] ?? true) ? 'active' : 'draft',
                'created_by' => $actor,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $users = self::resolveAudienceQuery($campaign, $memberIds)->pluck('id');
            $created = 0;
            $skipped = 0;
            $source = (($campaign['targetMode'] ?? 'unverified') === 'verified')
                ? self::SOURCE_ADMIN_REVERIFY
                : self::SOURCE_ADMIN;

            foreach ($users as $userId) {
                $exists = DB::table('gender_verification_requests')
                    ->where('campaign_id', $id)
                    ->where('user_id', $userId)
                    ->exists();
                if ($exists) {
                    $skipped++;

                    continue;
                }
                // Skip users who already have a pending submission.
                if (Verification::query()->where('user_id', $userId)->where('status', 'pending')->exists()) {
                    $skipped++;

                    continue;
                }
                DB::table('gender_verification_requests')->insert([
                    'campaign_id' => $id,
                    'user_id' => $userId,
                    'status' => 'pending',
                    'source' => $source,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
                if ($source === self::SOURCE_ADMIN_REVERIFY) {
                    User::query()->whereKey($userId)->update([
                        'verified' => false,
                        'selfie_status' => 'Action required',
                        'payout_reverification_required' => true,
                        'updated_at' => now(),
                    ]);
                } else {
                    User::query()->whereKey($userId)
                        ->where(fn ($q) => $q->where('verified', false)->orWhereNull('verified'))
                        ->update([
                            'selfie_status' => 'Not started',
                            'updated_at' => now(),
                        ]);
                }
                $created++;
            }

            return ['created' => $created, 'skipped' => $skipped, 'campaignId' => $id];
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $campaign
     * @param  list<int>  $memberIds
     */
    public static function resolveAudienceQuery(array $campaign, array $memberIds = [])
    {
        $query = User::query()->where('registration_complete', true)
            ->where(fn ($q) => $q->whereNull('status')->orWhere('status', '!=', 'deleted'));

        $audience = $campaign['audience'] ?? 'both';
        if ($audience === 'male') {
            $query->where('gender', 'Man');
        } elseif ($audience === 'female') {
            $query->where('gender', 'Woman');
        } else {
            $query->whereIn('gender', ['Man', 'Woman']);
        }

        $mode = $campaign['targetMode'] ?? 'unverified';
        if ($mode === 'unverified') {
            $query->where(fn ($q) => $q->where('verified', false)->orWhereNull('verified'))
                ->where(fn ($q) => $q->whereNull('selfie_status')->orWhere('selfie_status', '!=', 'Verified'));
        } elseif ($mode === 'verified') {
            $query->where(fn ($q) => $q->where('verified', true)->orWhere('selfie_status', 'Verified'));
        }

        if (! empty($campaign['onlineOnly'])) {
            $query->currentlyOnline();
        }
        if (! empty($campaign['activeOnly'])) {
            $query->where('updated_at', '>=', now()->subMinutes(15));
        }

        $ids = array_values(array_unique(array_filter(array_map('intval', $memberIds))));
        if ($ids && empty($campaign['allUnverified'])) {
            $query->whereIn('id', $ids);
        }

        return $query;
    }

    public static function markApproved(User $user, ?Verification $verification, ?string $actor = null): void
    {
        $user->forceFill([
            'verified' => true,
            'selfie_status' => 'Verified',
            'payout_reverification_required' => false,
            'payout_verified_at' => $user->payout_verified_at ?: now(),
        ])->save();

        if ($verification) {
            $meta = $verification->meta ?? [];
            unset($meta['rejectReason']);
            $verification->update([
                'status' => 'approved',
                'verified_at' => now(),
                'reviewed_by' => $actor,
                'meta' => $meta,
            ]);
            if ($verification->request_id && Schema::hasTable('gender_verification_requests')) {
                DB::table('gender_verification_requests')->where('id', $verification->request_id)->update([
                    'status' => 'approved',
                    'resolved_at' => now(),
                    'verification_id' => $verification->id,
                    'updated_at' => now(),
                ]);
            }
        }

        // Close open zero-amount withdrawal verification rows for this user.
        if (Schema::hasTable('withdrawal_requests')) {
            DB::table('withdrawal_requests')
                ->where('user_id', $user->id)
                ->whereNotNull('verification_video_path')
                ->whereIn('status', ['pending', 'approved'])
                ->where('amount', '<=', 0)
                ->update(['status' => 'approved', 'processed_at' => now(), 'updated_at' => now()]);
        }

        CoinBilling::forgetAdminMoneyCaches();
        self::notifyUser(
            $user,
            'Gender verification approved',
            'Your gender verification was approved. Your profile is now marked Verified.',
            'gender_verification_approved'
        );
    }

    public static function markRejected(User $user, ?Verification $verification, ?string $reason = null, ?string $actor = null): void
    {
        $user->forceFill([
            'verified' => false,
            'selfie_status' => 'Action required',
            'payout_reverification_required' => true,
            'payout_verified_at' => null,
        ])->save();

        if ($verification) {
            $meta = $verification->meta ?? [];
            $meta['rejectReason'] = $reason;
            $verification->update([
                'status' => 'rejected',
                'verified_at' => null,
                'reviewed_by' => $actor,
                'meta' => $meta,
            ]);
            if ($verification->request_id && Schema::hasTable('gender_verification_requests')) {
                DB::table('gender_verification_requests')->where('id', $verification->request_id)->update([
                    'status' => 'rejected',
                    'resolved_at' => now(),
                    'verification_id' => $verification->id,
                    'updated_at' => now(),
                ]);
            }
        }

        CoinBilling::forgetAdminMoneyCaches();
        $body = $reason
            ? 'Your gender verification was rejected: '.$reason.' You can record a new video.'
            : 'Your gender verification was rejected. You can record a new video.';
        self::notifyUser($user, 'Gender verification rejected', $body, 'gender_verification_rejected');
    }

    private static function notifyUser(User $user, string $title, string $body, string $type): void
    {
        AppNotification::create([
            'user_id' => $user->id,
            'type' => $type,
            'title' => $title,
            'body' => $body,
            'href' => '/alerts',
            'is_read' => false,
        ]);
        app()->terminating(static function () use ($user, $title, $body, $type): void {
            ExpoPushService::sendToUser($user, $title, $body, ['type' => $type, 'href' => '/alerts']);
        });
    }

    /**
     * Issue a 3-digit challenge for admin or withdrawal gender verification.
     *
     * @return array{challengeId:string,digits:list<int>,cameraPreviewVisibility:int,source:string}
     */
    public static function issueChallenge(User $user, string $source): array
    {
        $previous = Cache::get('gender_digits:'.$user->id);
        do {
            $digits = [random_int(0, 9), random_int(0, 9), random_int(0, 9)];
        } while ($digits === $previous);

        $id = (string) Str::uuid();
        Cache::put('gender_digits:'.$user->id, $digits, now()->addMinutes(10));
        Cache::put('gender_active_challenge:'.$user->id, $id, now()->addMinutes(3));
        Cache::put('gender_challenge:'.$id, [
            'user' => $user->id,
            'digits' => $digits,
            'issued' => now()->timestamp,
            'source' => $source,
        ], now()->addMinutes(3));

        // Keep payout challenge keys in sync so existing mobile clients keep working.
        Cache::put('payout_digits:'.$user->id, $digits, now()->addMinutes(10));
        Cache::put('payout_active_challenge:'.$user->id, $id, now()->addMinutes(3));
        Cache::put('payout_challenge:'.$id, [
            'user' => $user->id,
            'digits' => $digits,
            'issued' => now()->timestamp,
            'source' => $source,
        ], now()->addMinutes(3));

        return [
            'challengeId' => $id,
            'digits' => $digits,
            'cameraPreviewVisibility' => AppSetting::cameraPreviewVisibility(),
            'source' => $source,
        ];
    }

    public static function dashboardStats(): array
    {
        $members = User::query()->where('registration_complete', true);
        $verified = (clone $members)->where(fn ($q) => $q->where('verified', true)->orWhere('selfie_status', 'Verified'));
        $pendingVideos = Verification::query()->where('status', 'pending')->count();
        $pendingRequests = Schema::hasTable('gender_verification_requests')
            ? (int) DB::table('gender_verification_requests')->where('status', 'pending')->count()
            : 0;
        $onlineUnverified = (clone $members)->currentlyOnline()
            ->where(fn ($q) => $q->where('verified', false)->orWhereNull('verified'))
            ->count();

        return [
            'totalMembers' => (clone $members)->count(),
            'verifiedMen' => (clone $verified)->where('gender', 'Man')->count(),
            'verifiedWomen' => (clone $verified)->where('gender', 'Woman')->count(),
            'unverified' => (clone $members)->where(fn ($q) => $q->where('verified', false)->orWhereNull('verified'))->count(),
            'pendingRequests' => $pendingRequests,
            'submittedVideos' => $pendingVideos,
            'approved' => Verification::query()->where('status', 'approved')->count(),
            'rejected' => Verification::query()->where('status', 'rejected')->count(),
            'onlineUnverified' => $onlineUnverified,
            'adminInitiatedEnabled' => self::adminInitiatedEnabled(),
        ];
    }
}
