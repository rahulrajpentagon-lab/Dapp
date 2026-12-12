<?php

namespace App\Support;

use App\Models\AppSetting;
use App\Models\TalkUsage;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class DiscoveryRanking
{
    public const DEFAULTS = [
        'language' => 40, 'interest' => 30, 'age' => 20, 'communication' => 10,
        'online' => 300, 'recent' => 30, 'new' => 5, 'verified' => 5,
        'verificationScore' => 2,
        'initial' => 12, 'batch' => 12, 'rotation' => 24, 'fallback' => true,
    ];

    public static function settings(): array
    {
        $settings = array_replace(self::DEFAULTS, json_decode((string) AppSetting::getValue('discovery_ranking'), true) ?: []);
        $settings['initial'] = max(1, min((int) $settings['initial'], 80));
        $settings['batch'] = max(1, min((int) $settings['batch'], 80));

        return $settings;
    }

    private static function preferences(User $viewer): array
    {
        return [
            array_values(array_unique($viewer->pref_languages ?: $viewer->languages ?? [])),
            array_values(array_unique($viewer->visibleInterests())),
            (int) ($viewer->age_min ?: 18),
            (int) ($viewer->age_max ?: 99),
            array_keys(array_filter([
                'chat_enabled' => $viewer->chat_enabled,
                'voice_enabled' => $viewer->voice_enabled,
                'video_enabled' => $viewer->video_enabled,
            ])),
        ];
    }

    private static function status(User $profile, array $busy): array
    {
        $onCall = isset($busy[$profile->id]);
        $online = $profile->isCurrentlyOnline();

        return [
            'id' => $profile->id, 'online' => $online, 'busy' => $onCall,
            'availableToCall' => $online && ! $onCall && ($profile->voice_enabled || $profile->video_enabled),
            'recentlyActive' => ! $online && (bool) $profile->last_seen_at?->gte(now()->subDays(3)),
        ];
    }

    private static function compatibility(User $profile, array $card, array $preferences, array $settings): array
    {
        [$languages, $interests, $ageMin, $ageMax, $services] = $preferences;
        $shared = array_intersect($interests, $profile->visibleInterests());
        $sameLanguage = (bool) array_intersect($languages, $profile->languages ?? []);
        $age = $profile->age;
        $compatibleAge = $age >= $ageMin && $age <= $ageMax;
        $matchedServices = count(array_filter($services, fn ($service) => $profile->{$service}));
        $score = ($sameLanguage ? $settings['language'] : 0)
            + count($shared) * $settings['interest'] / max(1, count($interests))
            + ($compatibleAge ? $settings['age'] : 0)
            + $matchedServices * $settings['communication'] / max(1, count($services));
        $total = $settings['language'] + $settings['interest'] + $settings['age'] + $settings['communication'];

        return [
            'compatibility' => $total ? (int) round(100 * $score / $total) : 0,
            'sharedInterests' => array_values(array_map(fn ($key) => $card['interestLabels']->{$key} ?? $key, $shared)),
            'interestMatchCount' => count($shared),
            'sameLanguage' => $sameLanguage,
            'newMember' => (bool) $profile->created_at?->gte(now()->subDays(7)),
        ];
    }

    public static function profileDetails(User $profile, User $viewer, array $card, array $busyIds): array
    {
        return array_replace(
            $card,
            self::compatibility($profile, $card, self::preferences($viewer), self::settings()),
            self::status($profile, array_flip($busyIds)),
        );
    }

    public static function presence(Request $request, Builder $query, array $busy)
    {
        $ids = $request->validate(['presence' => 'required|string|max:2000'])['presence'];
        $ids = array_slice(array_filter(explode(',', $ids), 'ctype_digit'), 0, 100);

        return response()->json(['presence' => $query->whereIntegerInRaw('id', $ids)
            ->get(['id', 'last_seen_at', 'voice_enabled', 'video_enabled'])
            ->map(fn ($row) => self::status($row, array_flip($busy)))]);
    }

    public static function page(Request $request, Builder $query, array $listing, array $busy, string $sort, bool $interestMode, string $group, ?string $interest)
    {
        $request->validate(['cursor' => 'sometimes|string|max:90']);
        $viewer = $request->user();
        $settings = self::settings();
        $filters = $request->except('cursor');
        ksort($filters);
        $signature = hash('sha256', json_encode([$viewer->id, $filters, $group, $interest], JSON_THROW_ON_ERROR));
        $cursor = $request->query('cursor');
        $position = 0;
        $countOnly = $request->boolean('count_only');

        if ($countOnly && $cursor === null) {
            $count = match (true) {
                $group === 'top_earning' => count(self::earningOrder($query)),
                $interestMode => count(self::rank(clone $query, $viewer, $settings, $busy, $sort, true)),
                default => (clone $query)->reorder()->count('users.id'),
            };

            return response()->json(['profiles' => [], 'listing' => $listing, 'matchTotal' => $count, 'nextCursor' => null]);
        }

        if ($cursor !== null) {
            abort_unless(preg_match('/^([a-f0-9-]{36})\.(\d+)$/D', $cursor, $parts), 422, 'Invalid listing cursor.');
            [, $session, $position] = $parts;
            $snapshot = Cache::get("discovery:$session");
            abort_unless($snapshot && $snapshot['signature'] === $signature, 409, 'Refresh to restart the listing.');
        } else {
            $session = (string) Str::uuid();
            $snapshot = [
                'signature' => $signature,
                'ids' => $group === 'top_earning'
                    ? self::earningOrder($query)
                    : self::rank(clone $query, $viewer, $settings, $busy, $sort, $interestMode),
                'batch' => $settings['batch'],
            ];
            Cache::put("discovery:$session", $snapshot, now()->addHour());
        }

        $count = count($snapshot['ids']);
        $limit = $cursor === null ? $settings['initial'] : $snapshot['batch'];
        $profiles = [];
        $busy = array_flip($busy);
        $preferences = self::preferences($viewer);

        while (! $countOnly && count($profiles) < $limit && $position < $count) {
            $ids = array_slice($snapshot['ids'], (int) $position, $limit - count($profiles));
            $rows = (clone $query)->whereIntegerInRaw('id', $ids)->get()->keyBy('id');
            foreach ($ids as $id) {
                $position++;
                $profile = $rows->get($id);
                if (! $profile) {
                    continue;
                }
                $card = $profile->toCardArray(true);
                $card = array_replace($card, self::compatibility($profile, $card, $preferences, $settings));
                if ($group === 'nearby' && $request->query('locality') === 'city') {
                    $card['distance'] = $card['distanceKm'] = null;
                }
                $profiles[] = array_replace($card, self::status($profile, $busy));
            }
        }

        if ($countOnly) {
            return response()->json([
                'profiles' => [],
                'listing' => $listing,
                'matchTotal' => $count,
                'nextCursor' => null,
            ]);
        }

        return response()->json([
            'profiles' => $profiles,
            'listing' => $listing,
            'matchTotal' => $count,
            'nextCursor' => $position < $count ? "$session.$position" : null,
        ]);
    }

    public static function earningOrder(Builder $eligible): array
    {
        $rankedIds = Cache::remember('discovery_top_earners', 300, function () {
            $rates = CoinBilling::womanRates();
            $rupeesPerCoin = (float) CoinBilling::rates()['rupeesPerCoin'];
            $earnings = [];
            $usages = TalkUsage::query()->whereIn('status', ['ended', 'active', 'missed'])
                ->whereHas('peer', fn ($peer) => $peer->where('gender', 'Woman')->where('status', 'active')
                    ->where('registration_complete', true))
                ->select(['id', 'peer_id', 'kind', 'duration_seconds', 'messages_sent', 'meta']);

            foreach ($usages->lazyById(500) as $usage) {
                $share = CoinBilling::splitGross(CoinBilling::usageGrossInr($usage, $rates, $rupeesPerCoin))['woman'];
                if ($share > 0) {
                    $earnings[$usage->peer_id] = ($earnings[$usage->peer_id] ?? 0) + (int) round($share * 100);
                }
            }
            ksort($earnings);
            arsort($earnings, SORT_NUMERIC);

            return array_keys($earnings);
        });

        return array_values(array_intersect($rankedIds, (clone $eligible)->reorder()->pluck('users.id')->all()));
    }

    private static function rank(Builder $query, User $viewer, array $settings, array $busy, string $sort, bool $interestMode): array
    {
        [$languages, $interests, $ageMin, $ageMax, $services] = self::preferences($viewer);
        $sqlite = $query->getConnection()->getDriverName() === 'sqlite';
        $has = fn ($column) => $sqlite
            ? "exists (select 1 from json_each(users.$column) where value = ?)"
            : "json_contains(users.$column, json_quote(?))";
        $language = implode(' or ', array_fill(0, count($languages), $has('languages'))) ?: '0 = 1';
        $interest = implode(' + ', array_fill(0, count($interests), '(case when '.$has('interests').' then 1 else 0 end)')) ?: '0';
        $communication = implode(' + ', array_map(fn ($column) => "coalesce($column, 0)", $services)) ?: '0';
        $busySql = $busy ? 'users.id in ('.implode(',', array_map('intval', $busy)).')' : '0 = 1';
        $today = today('Asia/Kolkata');
        $query->reorder()->select('users.id');

        if ($interestMode) {
            $query->whereRaw("($interest) > 0", $interests);
        }
        if ($sort === 'top_rated') {
            $query->orderByDesc('rating_avg');
        } elseif ($sort === 'nearest') {
            $query->orderByRaw('case when distance_km is null then 1 else 0 end')->orderBy('distance_km');
        } elseif ($sort === 'recently_active') {
            $query->orderByDesc('last_seen_at');
        }

        $onlineSince = now()->subSeconds(User::ONLINE_TTL_SECONDS);
        $hasVerificationScore = Schema::hasColumn('users', 'verification_score');
        $scoreSql = $hasVerificationScore
            ? '+ case when verified then coalesce(verification_score, 0) * ? else 0 end'
            : '';
        $bindings = [
            ...$languages, $settings['language'], ...$interests, $settings['interest'] / max(1, count($interests)),
            $today->copy()->subYearsNoOverflow($ageMax + 1)->addDay()->toDateString(),
            $today->copy()->subYearsNoOverflow($ageMin)->addDay()->toDateString(), $settings['age'],
            $settings['communication'] / max(1, count($services)),
            now()->subDays(7), $settings['new'], $settings['verified'],
        ];
        if ($hasVerificationScore) {
            $bindings[] = (float) ($settings['verificationScore'] ?? 2);
        }
        $bindings[] = $viewer->id;
        $bindings[] = $viewer->id;
        $bindings[] = $viewer->id;

        $query->orderByRaw("case
            when last_seen_at >= ? and not ($busySql) and (chat_enabled or voice_enabled or video_enabled) then ? + 0
            when last_seen_at >= ? and not ($busySql) then ? + 0
            when last_seen_at >= ? then ? + 0
            when last_seen_at >= ? then ? + 0
            else 0 end desc", [
            $onlineSince, $settings['online'],
            $onlineSince, intdiv($settings['online'] * 3, 4),
            $onlineSince, intdiv($settings['online'], 2),
            now()->subDays(3), $settings['recent'],
        ])->orderByRaw("(case when ($language) then ? else 0 end
            + ($interest) * ?
            + case when dob >= ? and dob < ? then ? else 0 end
            + ($communication) * ?
            + case when created_at >= ? then ? else 0 end
            + case when verified then ? else 0 end
            $scoreSql
            + case when exists (
                select 1 from conversations c
                where ((c.user_one_id = ? and c.user_two_id = users.id)
                    or (c.user_two_id = ? and c.user_one_id = users.id))
                and exists (select 1 from messages m where m.conversation_id = c.id and m.sender_id = ?)
                and exists (select 1 from messages m where m.conversation_id = c.id and m.sender_id = users.id)
            ) then 5 else 0 end) desc", $bindings);

        if ($settings['rotation'] > 0) {
            $seed = intdiv(now()->timestamp, $settings['rotation'] * 3600) + $viewer->id;
            $query->orderByRaw('((users.id * ?) % 100003) desc', [1 + ($seed * 7919) % 100002]);
        }

        return $query->orderByDesc('last_seen_at')->orderBy('users.id')->pluck('users.id')->all();
    }
}
