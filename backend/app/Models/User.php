<?php

namespace App\Models;

use App\Services\PhotoPrivacyService;
use App\Support\CoinBilling;
use App\Support\DiscoveryCatalog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'registration_code_hash',
        'phone_code',
        'phone',
        'dob',
        'gender',
        'earning_joined',
        'legal_name',
        'bank_name',
        'account_number',
        'ifsc',
        'bank_phone',
        'display_name',
        'country',
        'state',
        'district',
        'city',
        'latitude',
        'longitude',
        'location_source',
        'location_accuracy',
        'location_updated_at',
        'languages',
        'education',
        'occupation',
        'marital_status',
        'job',
        'bio',
        'interests',
        'age_min',
        'age_max',
        'distance',
        'pref_languages',
        'pref_education',
        'pref_marital',
        'connection_type',
        'chat_enabled',
        'voice_enabled',
        'video_enabled',
        'video_style',
        'photos',
        'selfie_status',
        'mask_on',
        'terms_accepted',
        'verified',
        'verification_score',
        'bank_verification_status',
        'bank_verification_remarks',
        'bank_verified_at',
        'bank_submitted_at',
        'online',
        'last_seen_at',
        'expo_push_token',
        'compatibility',
        'rating_avg',
        'rating_count',
        'why',
        'last_active',
        'distance_km',
        'talk_plan',
        'coins',
        'registration_complete',
        'is_demo',
        'status',
        'settings',
        'rates',
    ];

    protected $hidden = [
        'password',
        'registration_code_hash',
        'remember_token',
        'account_number',
        'ifsc',
        'bank_phone',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'dob' => 'date',
            'earning_joined' => 'boolean',
            'languages' => 'array',
            'interests' => 'array',
            'pref_languages' => 'array',
            'photos' => 'array',
            'chat_enabled' => 'boolean',
            'voice_enabled' => 'boolean',
            'video_enabled' => 'boolean',
            'mask_on' => 'boolean',
            'terms_accepted' => 'boolean',
            'verified' => 'boolean',
            'verification_score' => 'integer',
            'payout_verified_at' => 'datetime',
            'bank_verified_at' => 'datetime',
            'bank_submitted_at' => 'datetime',
            'payout_reverification_required' => 'boolean',
            'online' => 'boolean',
            'last_seen_at' => 'datetime',
            'registration_complete' => 'boolean',
            'is_demo' => 'boolean',
            'settings' => 'array',
            'rates' => 'array',
            'coins' => 'float',
            'rating_avg' => 'float',
            'rating_count' => 'integer',
            'latitude' => 'float',
            'longitude' => 'float',
            'location_accuracy' => 'integer',
            'location_updated_at' => 'datetime',
        ];
    }

    /** Seconds without a presence ping before a user is treated as offline. */
    public const ONLINE_TTL_SECONDS = 180;

    public function getAgeAttribute(): ?int
    {
        return $this->dob ? $this->dob->age : null;
    }

    public function isCurrentlyOnline(): bool
    {
        if (! $this->last_seen_at) {
            return false;
        }

        return $this->last_seen_at->greaterThanOrEqualTo(
            now()->subSeconds(self::ONLINE_TTL_SECONDS)
        );
    }

    public function suspendByModerator(): void
    {
        $this->forceFill([
            'status' => 'suspended',
            'online' => false,
            'last_seen_at' => null,
            'last_active' => 'Blocked by admin',
            'expo_push_token' => null,
        ])->save();

        $this->tokens()->delete();
    }

    public function touchPresence(): void
    {
        $this->forceFill([
            'online' => true,
            'last_seen_at' => now(),
            'last_active' => 'Online now',
        ])->save();
    }

    public function markOffline(?string $label = null): void
    {
        $text = $label;
        if ($text === null) {
            $text = $this->last_seen_at
                ? 'Active '.$this->last_seen_at->diffForHumans(null, true).' ago'
                : 'Offline';
        }
        $this->forceFill([
            'online' => false,
            // Clear so isCurrentlyOnline() is false immediately (not after TTL).
            'last_seen_at' => null,
            'last_active' => $text,
        ])->save();
    }

    public function matchingLanguages(): array
    {
        return array_values(array_unique(array_filter($this->pref_languages ?: ($this->languages ?? []),
            fn ($language) => is_string($language) && trim($language) !== '')));
    }

    public function scopeSpeaksAny($query, array $languages)
    {
        if ($languages === []) {
            return $query->whereRaw('1 = 0');
        }

        return $query->where(function ($match) use ($languages) {
            foreach ($languages as $language) {
                $match->orWhereJsonContains('languages', $language);
            }
        });
    }

    public function scopeCurrentlyOnline($query)
    {
        return $query->where('last_seen_at', '>=', now()->subSeconds(self::ONLINE_TTL_SECONDS));
    }

    public static function sweepStaleOnline(): void
    {
        static::query()
            ->where('online', true)
            ->where(function ($q) {
                $q->whereNull('last_seen_at')
                    ->orWhere('last_seen_at', '<', now()->subSeconds(self::ONLINE_TTL_SECONDS));
            })
            ->update([
                'online' => false,
                'last_active' => 'Offline',
            ]);
    }

    public function verifications(): HasMany
    {
        return $this->hasMany(Verification::class);
    }

    public function supportTickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }

    public static function publicMediaUrl(?string $path): ?string
    {
        if (! $path) {
            return null;
        }
        if (str_starts_with($path, 'data:')) {
            return $path;
        }
        // Absolute URLs: rewrite stale LAN hosts so phones keep loading after Wi‑Fi IP changes.
        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return self::rewriteMediaHost($path);
        }

        $relative = Storage::disk('public')->url($path);

        return self::rewriteMediaHost(url($relative));
    }

    /** Keep /storage/... paths on the current APP_URL host. */
    private static function rewriteMediaHost(string $url): string
    {
        $app = rtrim((string) config('app.url'), '/');
        if ($app === '') {
            return $url;
        }
        $appParts = parse_url($app);
        $urlParts = parse_url($url);
        if (! is_array($appParts) || ! is_array($urlParts)) {
            return $url;
        }
        $path = (string) ($urlParts['path'] ?? '');
        if ($path === '' || ! str_contains($path, '/storage/')) {
            return $url;
        }
        $appPath = rtrim((string) ($appParts['path'] ?? ''), '/');
        // If URL already under APP_URL path + host, leave it.
        $currentHost = strtolower((string) ($urlParts['host'] ?? ''));
        $appHost = strtolower((string) ($appParts['host'] ?? ''));
        if ($currentHost === $appHost && ($appPath === '' || str_starts_with($path, $appPath.'/') || $path === $appPath)) {
            return $url;
        }
        // Map .../storage/foo → {APP_URL}/storage/foo
        $storagePos = strpos($path, '/storage/');
        if ($storagePos === false) {
            return $url;
        }
        $storageSuffix = substr($path, $storagePos); // /storage/...

        return $app.$storageSuffix;
    }

    /** Resolve photo URLs safe for non-review/admin listings. */
    public function publicPhotoUrls(): array
    {
        if ($this->hasOnlyGenderPlaceholder()) {
            $fallback = $this->genderPlaceholderUrl();

            return $fallback ? [$fallback] : [];
        }

        // This method is also used by admin list rows and chat oversight. Keep it
        // on the same privacy-safe path as member cards: masked profiles must
        // never turn their stored original paths into directly usable URLs.
        $out = app(PhotoPrivacyService::class)->publicCardPhotoUrls($this, false);

        if ($out === []) {
            $fallback = $this->genderPlaceholderUrl();

            return $fallback ? [$fallback] : [];
        }

        return $out;
    }

    /** Whether any public-facing photo should use its masked derivative. */
    public function masksPublicPhotos(): bool
    {
        if ((bool) $this->mask_on) {
            return true;
        }

        $settings = is_array($this->settings) ? $this->settings : [];

        return (is_array($settings['maskLayouts'] ?? null) && $settings['maskLayouts'] !== [])
            || is_array($settings['maskLayout'] ?? null);
    }

    /** True when the profile has no uploaded photo and only needs a gender default. */
    private function hasOnlyGenderPlaceholder(): bool
    {
        $photos = array_values(array_filter(
            $this->photos ?? [],
            fn ($photo) => is_string($photo) && trim($photo) !== ''
        ));
        if ($photos === []) {
            return true;
        }

        foreach ($photos as $photo) {
            $path = parse_url($photo, PHP_URL_PATH) ?: $photo;
            if (! preg_match('#(?:^|/)(?:placeholder-[^/]+\\.jpg|placeholders/(?:man|woman|default)\\.(?:jpg|png))$#i', $path)) {
                return false;
            }
        }

        return true;
    }

    /** Return a public, directly served gender-matched placeholder. */
    private function genderPlaceholderUrl(): ?string
    {
        $gender = strtolower(trim((string) $this->gender));
        $file = match ($gender) {
            'man', 'male', 'm' => 'man.png',
            'woman', 'female', 'f' => 'woman.png',
            default => 'default.jpg',
        };
        $path = public_path('profile-defaults/'.$file);

        if (! is_file($path)) {
            return null;
        }

        $request = request();
        $basePath = rtrim($request->getBaseUrl(), '/');

        return $request->getSchemeAndHttpHost().$basePath.'/profile-defaults/'.$file;
    }

    /**
     * @param  bool  $forList  Discover/home cards: skip slow on-demand mask generation.
     */
    public function visibleInterests(): array
    {
        return array_values(array_filter($this->interests ?? [], fn ($interest) => is_string($interest) && ! DiscoveryCatalog::isRetired($interest)));
    }

    public function toCardArray(bool $forList = false): array
    {
        $distanceKm = $this->distance_km;
        $distance = $distanceKm !== null ? $distanceKm.' km away' : null;
        $online = $this->isCurrentlyOnline();

        return [
            'id' => $this->id,
            'name' => $this->display_name ?: $this->name,
            'age' => $this->age,
            'gender' => $this->gender,
            'city' => $this->city ?: $this->district,
            'country' => $this->country,
            'state' => $this->state,
            'district' => $this->district,
            'languages' => $this->languages ?? [],
            'education' => $this->education,
            'occupation' => $this->occupation,
            'maritalStatus' => $this->marital_status,
            'job' => $this->job,
            'bio' => $this->bio,
            'interests' => $this->visibleInterests(),
            'interestLabels' => (object) DiscoveryCatalog::labelsFor($this->visibleInterests()),
            'verified' => (bool) $this->verified,
            'verificationScore' => $this->verification_score !== null ? (int) $this->verification_score : null,
            'online' => $online,
            'compatibility' => (int) ($this->compatibility ?: 80),
            'ratingAvg' => $this->rating_avg !== null ? round((float) $this->rating_avg, 1) : null,
            'ratingCount' => (int) ($this->rating_count ?? 0),
            'sharedInterests' => [],
            'why' => $this->why,
            'connection' => $this->connection_type,
            'distance' => $distance,
            'distanceKm' => $distanceKm,
            'lastActive' => $online
                ? 'Online now'
                : ($this->last_seen_at
                    ? 'Active '.$this->last_seen_at->diffForHumans(null, true).' ago'
                    : ($this->last_active ?: 'Offline')),
            // Public reads never wait for mask generation; missing derivatives fail closed.
            'photos' => ($this->hasOnlyGenderPlaceholder() ? [] : app(PhotoPrivacyService::class)->publicCardPhotoUrls($this, false))
                ?: array_values(array_filter([$this->genderPlaceholderUrl()])),
            'maskOn' => ! $this->hasOnlyGenderPlaceholder() && $this->masksPublicPhotos(),
            'photoProtected' => ! $this->hasOnlyGenderPlaceholder() && $this->masksPublicPhotos(),
            'chat' => (bool) $this->chat_enabled,
            'voice' => (bool) $this->voice_enabled,
            'video' => (bool) $this->video_enabled,
            'videoStyle' => $this->video_style,
            'rates' => $this->rates,
        ];
    }

    public function toProfileArray(): array
    {
        $privacy = app(PhotoPrivacyService::class);
        // Owner always sees clear photos (signed media URLs when mask is on).
        $base = $this->toCardArray();
        $base['photos'] = ($this->hasOnlyGenderPlaceholder() ? [] : $privacy->ownerPhotoUrls($this))
            ?: array_values(array_filter([$this->genderPlaceholderUrl()]));
        $base['photoProtected'] = false;
        $base['maskOn'] = ! $this->hasOnlyGenderPlaceholder() && $this->masksPublicPhotos();

        return array_merge($base, [
            'email' => $this->email,
            'phoneCode' => $this->phone_code,
            'phone' => $this->phone,
            'dob' => optional($this->dob)->format('Y-m-d'),
            'earningJoined' => (bool) $this->earning_joined,
            'legalName' => $this->legal_name,
            'bankName' => $this->bank_name,
            // Exposed only via this owner profile payload (still hidden from model JSON dumps).
            'accountNumber' => $this->account_number,
            'ifsc' => $this->ifsc,
            'bankPhone' => $this->bank_phone,
            'bankVerificationStatus' => strtolower((string) ($this->bank_verification_status ?? 'unverified')),
            'bankVerificationRemarks' => $this->bank_verification_remarks,
            'showEarnings' => CoinBilling::canShowEarnings($this),
            'totalEarningsInr' => CoinBilling::canShowEarnings($this)
                ? CoinBilling::womanTotalEarningsInr($this)
                : 0,
            'ageMin' => $this->age_min,
            'ageMax' => $this->age_max,
            'prefDistance' => $this->distance,
            'prefLanguages' => $this->pref_languages ?? [],
            'prefEducation' => $this->pref_education,
            'prefMarital' => $this->pref_marital,
            'selfieStatus' => $this->selfie_status,
            'termsAccepted' => (bool) $this->terms_accepted,
            'talkPlan' => $this->talk_plan,
            'coins' => round((float) $this->coins, 2),
            'registrationComplete' => (bool) $this->registration_complete,
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'locationSource' => $this->location_source,
            'locationAccuracy' => $this->location_accuracy,
            'locationUpdatedAt' => $this->location_updated_at
                ?->timezone(config('app.timezone'))
                ?->toIso8601String(),
            'settings' => $this->settings ?? [],
            'maskLayout' => is_array($this->settings['maskLayout'] ?? null)
                ? $this->settings['maskLayout']
                : null,
            'maskLayouts' => is_array($this->settings['maskLayouts'] ?? null)
                ? array_values($this->settings['maskLayouts'])
                : (is_array($this->settings['maskLayout'] ?? null)
                    ? [$this->settings['maskLayout']]
                    : null),
        ]);
    }

    /** Shape expected by the Ixoya admin members UI (superadmin). */
    public function toAdminArray(bool $detailed = false, bool $withWallet = true, bool $withConversationCount = true): array
    {
        $publicPhotos = $this->publicPhotoUrls();
        $verifiedLabel = $this->selfie_status
            ?: ($this->verified ? 'Verified' : ($this->registration_complete ? 'Pending review' : 'Not started'));
        if ($this->verified && $verifiedLabel !== 'Verified') {
            $verifiedLabel = 'Verified';
        }

        $statusRaw = strtolower((string) ($this->status ?: 'active'));
        $statusLabel = match ($statusRaw) {
            'suspended' => 'Suspended',
            'deactivated' => 'Deactivated',
            default => ($this->registration_complete ? 'Active' : 'Pending review'),
        };
        $online = $this->isCurrentlyOnline();

        // List endpoints pass false and fill counts in one batched query.
        $conversationCount = $withConversationCount
            ? (int) Conversation::query()
                ->where(function ($q) {
                    $q->where('user_one_id', $this->id)->orWhere('user_two_id', $this->id);
                })
                ->count()
            : 0;

        $row = [
            'id' => (string) $this->id,
            'profileId' => (string) $this->id,
            'name' => $this->display_name ?: $this->name,
            'email' => $this->email,
            'phone' => trim(($this->phone_code ?: '').' '.($this->phone ?: '')) ?: null,
            'city' => $this->city ?: $this->district,
            'country' => $this->country,
            'state' => $this->state,
            'district' => $this->district,
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'locationSource' => $this->location_source,
            'locationAccuracy' => $this->location_accuracy,
            'locationUpdatedAt' => $this->location_updated_at
                ?->timezone(config('app.timezone'))
                ?->toIso8601String(),
            'location' => collect([
                $this->district ?: $this->city,
                $this->state,
                $this->country,
            ])->filter(fn ($part) => filled($part) && $part !== '—')->implode(', ') ?: null,
            'locationDetail' => collect([
                $this->district ?: $this->city,
                $this->state,
                $this->country,
                $this->location_source ? strtoupper((string) $this->location_source) : null,
                ($this->latitude !== null && $this->longitude !== null)
                    ? round((float) $this->latitude, 5).', '.round((float) $this->longitude, 5)
                    : null,
            ])->filter(fn ($part) => filled($part) && $part !== '—')->implode(' · ') ?: null,
            'gender' => $this->gender,
            'age' => $this->age,
            'joined' => optional($this->created_at)->format('Y-m-d') ?: '—',
            'lastActive' => $online
                ? 'Online now'
                : ($this->last_seen_at
                    ? 'Active '.$this->last_seen_at->diffForHumans(null, true).' ago'
                    : ($this->last_active ?: '—')),
            'status' => $statusLabel,
            'statusRaw' => $statusRaw,
            'blocked' => $statusRaw === 'suspended',
            'online' => $online,
            'verified' => $verifiedLabel,
            'selfieStatus' => $this->selfie_status,
            'chats' => $conversationCount,
            'conversationCount' => $conversationCount,
            'voice' => 0,
            'video' => 0,
            'reports' => 0,
            'earning' => (bool) $this->earning_joined,
            'balance' => 0,
            'coins' => round((float) $this->coins, 2),
            'wallet' => $withWallet
                ? CoinBilling::memberWalletSummary($this)
                : [
                    'role' => $this->gender === 'Woman' ? 'woman' : ($this->gender === 'Man' ? 'man' : 'other'),
                    'balanceCoins' => round((float) $this->coins, 2),
                    'purchasedCoins' => 0,
                    'purchasedInr' => 0,
                    'spentCoins' => 0,
                    'spentInr' => 0,
                    'earnedInr' => 0,
                    'peersSpentWith' => 0,
                    'spendersCount' => 0,
                ],
            'notes' => ($this->settings['adminNotes'] ?? null),
            'photo' => $publicPhotos[0] ?? null,
            'photos' => $publicPhotos,
            'publicPhotos' => $publicPhotos,
            'registrationComplete' => (bool) $this->registration_complete,
            'maskOn' => $this->masksPublicPhotos(),
            'live' => $online,
        ];

        // Always expose latest verification media so admin list + detail can preview it.
        $latest = $this->relationLoaded('verifications')
            ? $this->verifications->sortByDesc('id')->first()
            : $this->verifications()->latest('id')->first();
        if ($latest) {
            $media = $latest->toAdminMediaArray();
            $row['verificationVideoUrl'] = $media['videoUrl'];
            $row['verificationSnapshotUrl'] = $media['snapshotUrl'];
            $row['verificationHasVideo'] = $media['hasVideo'];
            $row['verificationHasSnapshot'] = $media['hasSnapshot'];
            $row['verificationDetectedGender'] = $media['detectedGender'];
            $row['verificationAt'] = $media['verifiedAt'] ?: $media['createdAt'];
            $row['verificationDuration'] = $media['durationSeconds'];
            $row['verificationGenderConfidence'] = $media['genderConfidence'];
            $row['verificationFaceScore'] = $media['faceScore'];
            $row['verificationEstimatedAge'] = $media['estimatedAge'];
            $row['verificationStatus'] = $media['status'];
            $row['verificationScore'] = $this->verification_score !== null ? (int) $this->verification_score : null;
        } else {
            $row['verificationVideoUrl'] = null;
            $row['verificationSnapshotUrl'] = null;
            $row['verificationHasVideo'] = false;
            $row['verificationHasSnapshot'] = false;
            $row['verificationDetectedGender'] = null;
            $row['verificationAt'] = null;
            $row['verificationDuration'] = null;
            $row['verificationGenderConfidence'] = null;
            $row['verificationFaceScore'] = null;
            $row['verificationEstimatedAge'] = null;
            $row['verificationStatus'] = null;
            $row['verificationScore'] = $this->verification_score !== null ? (int) $this->verification_score : null;
        }

        if ($detailed) {
            // Superadmin always sees clear / unmasked photos (signed when mask is on).
            $clearPhotos = app(PhotoPrivacyService::class)->ownerPhotoUrls($this);
            $row['clearPhotos'] = $clearPhotos;
            $row['photos'] = $clearPhotos ?: $publicPhotos;
            $row['photo'] = ($clearPhotos[0] ?? null) ?: ($publicPhotos[0] ?? null);
            $row['dob'] = optional($this->dob)->format('Y-m-d');
            $row['bio'] = $this->bio;
            $row['languages'] = $this->languages ?? [];
            $row['education'] = $this->education;
            $row['occupation'] = $this->occupation;
            $row['job'] = $this->job;
            $row['maritalStatus'] = $this->marital_status;
            $row['interests'] = $this->visibleInterests();
            $row['legalName'] = $this->legal_name;
            $row['bankName'] = $this->bank_name;
            $row['accountNumber'] = $this->account_number;
            $row['ifsc'] = $this->ifsc;
            $row['bankPhone'] = $this->bank_phone;
            $row['bankVerificationStatus'] = strtolower((string) ($this->bank_verification_status ?? 'unverified'));
            $row['bankVerificationRemarks'] = $this->bank_verification_remarks;
            $row['bankVerifiedAt'] = optional($this->bank_verified_at)?->toIso8601String();
            $row['bankSubmittedAt'] = optional($this->bank_submitted_at)?->toIso8601String();
            $row['earnings'] = CoinBilling::earningsPayload($this, true);
            $row['money'] = CoinBilling::memberMoneyLedger($this);
            $row['wallet'] = [
                'role' => $row['money']['role'] ?? null,
                'coinPriceInr' => $row['money']['coinPriceInr'] ?? null,
                'balanceCoins' => $row['money']['balanceCoins'] ?? 0,
                'balanceInr' => $row['money']['balanceInr'] ?? 0,
                'purchasedCoins' => $row['money']['purchasedCoins'] ?? 0,
                'purchasedInr' => $row['money']['purchasedInr'] ?? 0,
                'spentCoins' => $row['money']['spentCoins'] ?? 0,
                'spentInr' => $row['money']['spentInr'] ?? 0,
                'earnedInr' => $row['money']['earnedInr'] ?? 0,
                'grossInr' => $row['money']['grossInr'] ?? 0,
                'adminCommissionInr' => $row['money']['adminCommissionInr'] ?? 0,
                'peersSpentWith' => $row['money']['peersSpentWith'] ?? 0,
                'spendersCount' => $row['money']['spendersCount'] ?? 0,
            ];
            $row['withdrawals'] = WithdrawalRequest::query()
                ->where('user_id', $this->id)
                ->orderByDesc('id')
                ->limit(40)
                ->get()
                ->map(fn (WithdrawalRequest $w) => $w->toArraySummary())
                ->values()
                ->all();
            $row['talkPlan'] = $this->talk_plan;
            $row['videoStyle'] = $this->video_style;
            $row['chatEnabled'] = (bool) $this->chat_enabled;
            $row['voiceEnabled'] = (bool) $this->voice_enabled;
            $row['videoEnabled'] = (bool) $this->video_enabled;
            $row['voice'] = (int) TalkUsage::where('user_id', $this->id)->where('kind', 'audio')->count();
            $row['video'] = (int) TalkUsage::where('user_id', $this->id)->where('kind', 'video')->count();
            $row['talkTotals'] = [
                'chats' => $conversationCount,
                'chatSessions' => (int) TalkUsage::where('user_id', $this->id)->where('kind', 'chat')->count(),
                'audioCalls' => $row['voice'],
                'videoCalls' => $row['video'],
                'messagesSent' => (int) TalkUsage::where('user_id', $this->id)->sum('messages_sent'),
                'totalCallSeconds' => (int) TalkUsage::where('user_id', $this->id)
                    ->whereIn('kind', ['audio', 'video'])
                    ->sum('duration_seconds'),
                'totalPaid' => (int) TalkPayment::where('user_id', $this->id)->where('status', 'paid')->sum('amount'),
            ];
            $row['talkUsages'] = TalkUsage::where('user_id', $this->id)
                ->orderByDesc('id')
                ->limit(40)
                ->get()
                ->map(fn (TalkUsage $u) => $u->toArraySummary())
                ->values()
                ->all();
            $row['messageCount'] = (int) Message::query()
                ->whereHas('conversation', function ($q) {
                    $q->where('user_one_id', $this->id)->orWhere('user_two_id', $this->id);
                })
                ->count();

            $history = $this->relationLoaded('verifications')
                ? $this->verifications->sortByDesc('id')->values()
                : $this->verifications()->orderByDesc('id')->limit(20)->get();
            $row['verifications'] = $history
                ->map(fn (Verification $v) => $v->toAdminMediaArray())
                ->values()
                ->all();
        }

        return $row;
    }
}
