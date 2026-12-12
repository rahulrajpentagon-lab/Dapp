<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CallSession;
use App\Models\Like;
use App\Models\User;
use App\Support\DiscoveryCatalog;
use App\Support\DiscoveryRanking;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class DiscoverController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $rankedListing = $request->boolean('paginate');
        $q = trim((string) $request->query('q', ''));
        $language = $request->query('language');
        $languages = $request->query('languages');
        $matchingLanguages = array_values(array_unique(array_filter($user->languages ?? [],
            fn ($value) => is_string($value) && trim($value) !== '')));
        $filterLanguages = $rankedListing
            ? (DiscoveryRanking::settings()['fallback'] ? [] : ($user->pref_languages ?: $matchingLanguages))
            : $matchingLanguages;
        if (is_string($languages)) {
            $filterLanguages = $languages === 'All' ? [] : array_values(array_unique(array_filter(
                array_map('trim', explode(',', $languages, 32)),
                fn ($value) => $value !== '',
            )));
        } elseif (is_string($language) && $language !== 'All' && trim($language) !== '') {
            $filterLanguages = [trim($language)];
        }
        $rankingLanguages = $filterLanguages ?: $matchingLanguages;
        $catalog = DiscoveryCatalog::current();
        $listing = [
            'sorts' => array_map(fn ($option) => array_intersect_key($option, ['key' => true, 'label' => true]), $catalog['sorts']),
            'tabs' => array_map(fn ($tab) => array_intersect_key($tab, ['key' => true, 'label' => true, 'group' => true]), $catalog['tabs']),
        ];
        $sortKey = $request->query('sort', 'matched_language');
        $sorts = array_column($catalog['sorts'], 'strategy', 'key');
        $sort = is_string($sortKey) ? ($sorts[$sortKey] ?? 'matched_language') : 'matched_language';
        $ageMin = min(99, max(18, (int) $request->query('age_min', 18)));
        $ageMax = min(99, max(18, (int) $request->query('age_max', 50)));
        if ($ageMin > $ageMax) {
            [$ageMin, $ageMax] = [$ageMax, $ageMin];
        }
        $maxDistance = max(1, (int) $request->query('distance', 500));
        $filter = $request->query('filter', 'all');
        $filter = is_string($filter) ? $filter : 'all';
        $tab = array_column($catalog['tabs'], null, 'key')[$filter] ?? [];
        $interest = $tab['interest'] ?? null;
        $group = $tab['group'] ?? 'all';
        $services = array_intersect_key([
            'video' => 'video_enabled',
            'audio' => 'voice_enabled',
            'message' => 'chat_enabled',
        ], array_flip(explode(',', (string) $request->query('services', ''))));
        $useCity = $request->query('locality') === 'city';
        $city = trim((string) ($user->city ?: $user->district));
        if (DiscoveryCatalog::isRetired($filter) || ($useCity && $group === 'nearby' && $city === '')) {
            return response()->json(['profiles' => [], 'listing' => $listing]);
        }
        $state = trim((string) $user->state);
        $country = trim((string) $user->country);
        $locality = '(city = ? or district = ?)';
        $localityArgs = [$city, $city];
        foreach (['state' => $state, 'country' => $country] as $column => $value) {
            if ($value !== '') {
                $locality .= " and ($column = ? or $column is null or $column = '')";
                $localityArgs[] = $value;
            }
        }
        $interestMode = in_array($filter, ['interests', 'matches'], true);
        $limit = min(80, max(12, (int) $request->query('limit', $interestMode ? 60 : 36)));

        $busyIds = $rankedListing && $group !== 'premium'
            ? Cache::remember('discover_busy_user_ids', 5, fn () => CallSession::busyUserIds())
            : CallSession::busyUserIds();

        $query = User::query()
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->where('id', '!=', $user->id)
            ->whereNotIn('id', DB::table('blocks')->select('blocked_user_id')->where('user_id', $user->id))
            ->whereNotIn('id', DB::table('passes')->select('target_user_id')->where('user_id', $user->id));

        if (! $rankedListing || $group === 'premium') {
            $query->whereIntegerNotInRaw('id', $busyIds);
        }

        if ($rankedListing) {
            $query->where(fn ($visible) => $visible->whereNull('settings->discovery')
                ->orWhere('settings->discovery', '!=', 'hidden'))
                ->whereNotIn('id', DB::table('blocks')->select('user_id')->where('blocked_user_id', $user->id));

            if ($request->has('presence')) {
                return DiscoveryRanking::presence($request, $query, $busyIds);
            }
        }

        if ($filterLanguages !== []) {
            $query->speaksAny($filterLanguages);
        }

        if ($interest !== null) {
            $query->whereJsonContains('interests', $interest);
        }

        // Dating rule: men only see women; women only see men.
        $wantGender = self::oppositeGender($user->gender);
        if ($wantGender) {
            $query->where('gender', $wantGender);
        }

        if ($q !== '') {
            $like = '%'.$q.'%';
            $matchingInterests = array_filter($catalog['interests'], fn ($interest) => mb_stripos($interest['label'], $q) !== false);
            $query->where(function ($inner) use ($like, $matchingInterests) {
                $inner->where('display_name', 'like', $like)
                    ->orWhere('city', 'like', $like)
                    ->orWhere('bio', 'like', $like);
                if ($inner->getConnection()->getDriverName() === 'sqlite') {
                    $inner->orWhereRaw('EXISTS (SELECT 1 FROM json_each(users.interests) WHERE value LIKE ?)', [$like]);
                } else {
                    $inner->orWhereRaw('JSON_SEARCH(interests, "one", ?) IS NOT NULL', [$like]);
                }
                foreach ($matchingInterests as $interest) {
                    $inner->orWhereJsonContains('interests', $interest['key']);
                }
            });
        }

        // Age via DOB in SQL so we don't hydrate the whole table.
        $today = today('Asia/Kolkata');
        $query->where('dob', '<', $today->copy()->subYearsNoOverflow($ageMin)->addDay()->toDateString())
            ->where('dob', '>=', $today->copy()->subYearsNoOverflow($ageMax + 1)->addDay()->toDateString());

        if ($services !== []) {
            $query->where(function ($inner) use ($services) {
                foreach ($services as $column) {
                    $inner->orWhere($column, true);
                }
            });
        }

        if ($group === 'premium') {
            $query->currentlyOnline()->where('rating_avg', '>', 0);
        } elseif ($group === 'five_star') {
            $query->where('rating_avg', '>=', 5);
        } elseif ($group === 'online') {
            $query->currentlyOnline();
        } elseif ($group === 'nearby') {
            if ($useCity) {
                $query->whereRaw($locality, $localityArgs);
            } else {
                $query->where(function ($inner) {
                    $inner->whereNull('distance_km')->orWhere('distance_km', '<=', 15);
                });
            }
        } elseif (in_array($group, ['single', 'married'], true)) {
            $query->where('marital_status', ucfirst($group));
        } elseif ($group === 'verified') {
            $query->where('verified', true);
        }

        if ($request->query('distance') !== 'anywhere' && ! ($useCity && $group === 'nearby')) {
            $query->where(function ($inner) use ($maxDistance) {
                $inner->whereNull('distance_km')->orWhere('distance_km', '<=', $maxDistance);
            });
        }
        if ($rankedListing) {
            return DiscoveryRanking::page($request, $query, $listing, $busyIds, $sort, $interestMode, $group, $interest);
        }
        if ($group === 'premium') {
            $profiles = $query->orderByDesc('rating_avg')->orderByDesc('last_seen_at')->orderBy('users.id')
                ->limit($limit)->get()->map(fn (User $profile) => $profile->toCardArray(true));

            return response()->json(['profiles' => $profiles, 'listing' => $listing]);
        }
        if ($group === 'top_earning') {
            $ids = array_slice(DiscoveryRanking::earningOrder($query), 0, $limit);
            $rows = $query->whereIntegerInRaw('id', $ids)->get()->keyBy('id');
            $profiles = array_values(array_filter(array_map(fn ($id) => $rows->get($id)?->toCardArray(true), $ids)));

            return response()->json(['profiles' => $profiles, 'listing' => $listing]);
        }
        if ($sort === 'nearest') {
            $query->orderByRaw('CASE WHEN distance_km IS NULL THEN 1 ELSE 0 END')->orderBy('distance_km');
        }
        if ($useCity && $city !== '' && $filter === 'all' && $group === 'all') {
            $query->select('users.*')->selectRaw("case when $locality then 1 else 0 end as city_match", $localityArgs)
                ->orderByDesc('city_match');
        }

        $myInterests = collect($user->visibleInterests())
            ->map(fn ($i) => strtolower(trim((string) $i)))
            ->filter()
            ->values()
            ->all();

        // Pull a wider pool, then rank interest matches first.
        $poolLimit = $interestMode
            ? min(250, max($limit * 5, 120))
            : min(120, max($limit * 3, 48));
        $pool = $query
            ->when($sort === 'top_rated', fn ($rows) => $rows->orderByDesc('rating_avg'))
            ->orderByDesc('last_seen_at')
            ->orderByDesc('compatibility')
            ->limit($poolLimit)
            ->get();

        $ranked = $pool->map(function (User $profile) use ($myInterests, $rankingLanguages) {
            $theirs = collect($profile->visibleInterests())
                ->map(fn ($i) => strtolower(trim((string) $i)))
                ->filter()
                ->values()
                ->all();
            $shared = array_values(array_intersect($myInterests, $theirs));
            $sharedLabels = collect($profile->visibleInterests())
                ->filter(fn ($i) => in_array(strtolower(trim((string) $i)), $shared, true))
                ->values()
                ->all();

            return [
                'profile' => $profile,
                'shared' => $sharedLabels,
                'match' => count($shared),
                'languageMatch' => count(array_intersect($rankingLanguages, $profile->languages ?? [])),
                'online' => $profile->isCurrentlyOnline() ? 1 : 0,
                'local' => (int) $profile->city_match,
                'seen' => optional($profile->last_seen_at)?->timestamp ?? 0,
                'compat' => (int) ($profile->compatibility ?: 0),
                'rating' => (float) ($profile->rating_avg ?: 0),
                'distance' => $profile->distance_km === null ? -INF : -(float) $profile->distance_km,
            ];
        })
            ->when($interestMode, fn ($rows) => $rows->filter(fn ($row) => $row['match'] > 0))
            ->sort(function ($a, $b) use ($sort) {
                $primary = match ($sort) {
                    'recently_active' => 'seen',
                    'top_rated' => 'rating',
                    'nearest' => 'distance',
                    default => 'languageMatch',
                };
                if ($a[$primary] !== $b[$primary]) {
                    return $b[$primary] <=> $a[$primary];
                }

                if ($a['match'] !== $b['match']) {
                    return $b['match'] <=> $a['match'];
                }
                if ($a['local'] !== $b['local']) {
                    return $b['local'] <=> $a['local'];
                }
                if ($a['online'] !== $b['online']) {
                    return $b['online'] <=> $a['online'];
                }
                if ($a['rating'] !== $b['rating']) {
                    return $b['rating'] <=> $a['rating'];
                }
                if ($a['seen'] !== $b['seen']) {
                    return $b['seen'] <=> $a['seen'];
                }

                return $b['compat'] <=> $a['compat'];
            })
            ->take($limit)
            ->values()
            ->map(function ($row) use ($useCity, $group) {
                $card = $row['profile']->toCardArray(true);
                $card['sharedInterests'] = array_map(fn ($key) => $card['interestLabels']->{$key} ?? $key, $row['shared']);
                $card['interestMatchCount'] = $row['match'];
                if ($useCity && $group === 'nearby') {
                    $card['distance'] = null;
                    $card['distanceKm'] = null;
                }

                return $card;
            });

        return response()->json(['profiles' => $ranked, 'listing' => $listing]);
    }

    public function like(Request $request, int $id)
    {
        $user = $request->user();
        if ($id === $user->id) {
            return response()->json(['message' => 'Cannot like yourself.'], 422);
        }

        Like::firstOrCreate([
            'user_id' => $user->id,
            'target_user_id' => $id,
        ]);

        return response()->json(['message' => 'Liked.']);
    }

    public function pass(Request $request, int $id)
    {
        $user = $request->user();
        DB::table('passes')->updateOrInsert(
            ['user_id' => $user->id, 'target_user_id' => $id],
            ['created_at' => now(), 'updated_at' => now()]
        );

        return response()->json(['message' => 'Passed.']);
    }

    public static function oppositeGender(?string $gender): ?string
    {
        $g = strtolower(trim((string) $gender));
        if (in_array($g, ['man', 'male', 'm'], true)) {
            return 'Woman';
        }
        if (in_array($g, ['woman', 'female', 'f', 'w'], true)) {
            return 'Man';
        }

        return null;
    }
}
