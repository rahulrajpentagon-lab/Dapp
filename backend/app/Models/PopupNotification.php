<?php

namespace App\Models;

use App\Services\BankVerificationService;
use App\Support\CoinBilling;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

class PopupNotification extends Model
{
    public const TYPES = [
        'general',
        'app_update',
        'maintenance',
        'promotional',
        'wallet_recharge',
        'new_feature',
        'referral',
        'safety',
        'custom',
    ];

    public const FREQUENCIES = [
        'once',
        'every_open',
        'once_per_day',
        'once_per_session',
        'until_action',
        'after_hours',
    ];

    public const STATUSES = ['draft', 'scheduled', 'active', 'inactive', 'expired'];

    public const PLATFORMS = ['android', 'ios', 'web', 'all'];

    public const BUTTON_ACTIONS = ['close', 'later', 'external_url', 'play_store', 'app_store', 'update', 'route'];

    public const BUTTON_STYLES = ['primary', 'secondary', 'outline', 'danger', 'link'];

    public const DISPLAY_STYLES = ['center', 'bottom_sheet', 'banner'];

    public const SIZES = ['small', 'medium', 'large'];

    protected $fillable = [
        'name',
        'popup_type',
        'title',
        'body',
        'image_url',
        'buttons',
        'design',
        'targeting',
        'priority',
        'status',
        'starts_at',
        'ends_at',
        'audience',
        'is_active',
        'frequency',
        'frequency_value',
        'views_count',
        'dismissals_count',
        'clicks_count',
        'release_notes',
        'android_url',
        'ios_url',
        'latest_version',
        'min_version',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'is_active' => 'boolean',
            'buttons' => 'array',
            'design' => 'array',
            'targeting' => 'array',
            'priority' => 'integer',
            'frequency_value' => 'integer',
            'views_count' => 'integer',
            'dismissals_count' => 'integer',
            'clicks_count' => 'integer',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'popup_notification_user');
    }

    public function dismissals(): HasMany
    {
        return $this->hasMany(PopupNotificationDismissal::class);
    }

    public function isCurrentlyActive(?Carbon $now = null): bool
    {
        return $this->effectiveStatus($now) === 'active';
    }

    /**
     * Stored "draft" wins; otherwise the status is derived from the toggle and schedule window.
     */
    public function effectiveStatus(?Carbon $now = null): string
    {
        $now = $now ?: now();

        if ($this->status === 'draft') {
            return 'draft';
        }
        if (! $this->is_active) {
            return 'inactive';
        }
        if ($this->starts_at && $this->starts_at > $now) {
            return 'scheduled';
        }
        if ($this->ends_at && $this->ends_at < $now) {
            return 'expired';
        }

        return 'active';
    }

    public function popupType(): string
    {
        return in_array($this->popup_type, self::TYPES, true) ? $this->popup_type : 'general';
    }

    /**
     * @param  array{platform?: ?string, appVersion?: ?string}|null  $context  Device context; when null the
     *                                                                         platform/version rules are skipped.
     */
    public function targetsUser(User $user, ?array $context = null): bool
    {
        return $this->matchesAudience($user) && $this->matchesTargeting($user, $context);
    }

    public function matchesAudience(User $user): bool
    {
        $audience = strtolower((string) $this->audience);
        if ($audience === 'all') {
            return true;
        }

        $gender = strtolower(trim((string) ($user->gender ?? '')));
        if ($audience === 'male' || $audience === 'man') {
            return in_array($gender, ['man', 'male', 'm'], true);
        }
        if ($audience === 'female' || $audience === 'woman') {
            return in_array($gender, ['woman', 'female', 'f'], true);
        }
        if ($audience === 'users') {
            return $this->users()->where('users.id', $user->id)->exists();
        }

        return false;
    }

    /**
     * Extra targeting rules from the `targeting` JSON (all optional; missing keys never restrict).
     *
     * @param  array{platform?: ?string, appVersion?: ?string}|null  $context
     */
    public function matchesTargeting(User $user, ?array $context = null): bool
    {
        $rules = is_array($this->targeting) ? $this->targeting : [];
        if ($rules === []) {
            return true;
        }

        $userType = strtolower((string) ($rules['userType'] ?? 'all'));
        if (in_array($userType, ['new', 'existing'], true)) {
            $days = max(1, (int) ($rules['newUserDays'] ?? 7));
            $isNew = $user->created_at !== null && $user->created_at >= now()->subDays($days);
            if (($userType === 'new') !== $isNew) {
                return false;
            }
        }

        $verified = $this->triState($rules['verified'] ?? null);
        if ($verified !== null && (bool) $user->verified !== $verified) {
            return false;
        }

        $bankVerified = $this->triState($rules['bankVerified'] ?? null);
        if ($bankVerified !== null) {
            $isBankVerified = strtolower((string) ($user->bank_verification_status ?? ''))
                === BankVerificationService::STATUS_VERIFIED;
            if ($isBankVerified !== $bankVerified) {
                return false;
            }
        }

        foreach (['countries' => 'country', 'cities' => 'city'] as $ruleKey => $attribute) {
            $allowed = $this->lowerList($rules[$ruleKey] ?? []);
            if ($allowed !== [] && ! in_array(strtolower(trim((string) $user->{$attribute})), $allowed, true)) {
                return false;
            }
        }

        $languages = $this->lowerList($rules['languages'] ?? []);
        if ($languages !== []) {
            $spoken = $this->lowerList(is_array($user->languages) ? $user->languages : []);
            if (array_intersect($languages, $spoken) === []) {
                return false;
            }
        }

        $balance = null;
        foreach (['walletMin' => '>=', 'walletMax' => '<='] as $ruleKey => $operator) {
            if (! isset($rules[$ruleKey]) || $rules[$ruleKey] === '' || ! is_numeric($rules[$ruleKey])) {
                continue;
            }
            $balance ??= CoinBilling::balance($user);
            $limit = (float) $rules[$ruleKey];
            if ($operator === '>=' ? $balance < $limit : $balance > $limit) {
                return false;
            }
        }

        if ($context === null) {
            return true;
        }

        $platforms = $this->lowerList($rules['platforms'] ?? []);
        if ($platforms !== [] && ! in_array('all', $platforms, true)) {
            $platform = strtolower((string) ($context['platform'] ?? 'web'));
            if (! in_array($platform, $platforms, true)) {
                return false;
            }
        }

        $appVersion = self::normalizeVersion($context['appVersion'] ?? null);
        $minVersion = self::normalizeVersion($rules['appVersionMin'] ?? null);
        $maxVersion = self::normalizeVersion($rules['appVersionMax'] ?? null);
        if ($minVersion !== null && version_compare($appVersion ?? '0.0.0', $minVersion, '<')) {
            return false;
        }
        if ($maxVersion !== null && version_compare($appVersion ?? '0.0.0', $maxVersion, '>')) {
            return false;
        }

        return true;
    }

    /** Lowest app version still allowed to run (column first, then targeting.minSupportedVersion). */
    public function minSupportedVersion(): ?string
    {
        $targeting = is_array($this->targeting) ? $this->targeting : [];

        return self::normalizeVersion($this->min_version)
            ?? self::normalizeVersion($targeting['minSupportedVersion'] ?? null);
    }

    /**
     * App-update popups are pointless once the client already runs the latest build.
     * Unknown client versions are treated as "update needed".
     */
    public function isUpdateNeeded(?string $appVersion): bool
    {
        if ($this->popupType() !== 'app_update') {
            return true;
        }

        $current = self::normalizeVersion($appVersion);
        if ($current === null) {
            return true;
        }

        $target = self::normalizeVersion($this->latest_version) ?? $this->minSupportedVersion();
        if ($target === null) {
            return true;
        }

        return version_compare($current, $target, '<');
    }

    public function isMandatoryFor(?string $appVersion): bool
    {
        $design = is_array($this->design) ? $this->design : [];
        if (! empty($design['mandatory'])) {
            return true;
        }

        $minimum = $this->popupType() === 'app_update' ? $this->minSupportedVersion() : null;
        $current = self::normalizeVersion($appVersion);

        return $minimum !== null && $current !== null && version_compare($current, $minimum, '<');
    }

    public static function normalizeVersion(mixed $value): ?string
    {
        $text = trim((string) $value);
        if ($text === '') {
            return null;
        }
        $text = ltrim($text, 'vV');

        return preg_match('/^\d+(\.\d+){0,3}/', $text, $match) === 1 ? $match[0] : null;
    }

    private function triState(mixed $value): ?bool
    {
        if ($value === null || $value === '' || $value === 'any') {
            return null;
        }

        return filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    }

    /**
     * @return list<string>
     */
    private function lowerList(mixed $value): array
    {
        if (is_string($value)) {
            $value = preg_split('/[,\n]+/', $value) ?: [];
        }
        if (! is_array($value)) {
            return [];
        }

        return array_values(array_filter(array_map(
            fn ($item) => strtolower(trim((string) $item)),
            $value,
        ), fn (string $item) => $item !== ''));
    }

    /**
     * @return list<array{text: string, style: string, color: ?string, action: string, url: ?string, route: ?string}>
     */
    public function normalizedButtons(): array
    {
        $buttons = [];
        foreach (array_slice(is_array($this->buttons) ? $this->buttons : [], 0, 3) as $button) {
            if (! is_array($button) || trim((string) ($button['text'] ?? '')) === '') {
                continue;
            }
            $buttons[] = [
                'text' => (string) $button['text'],
                'style' => in_array($button['style'] ?? '', self::BUTTON_STYLES, true) ? $button['style'] : 'primary',
                'color' => ($button['color'] ?? null) ?: null,
                'action' => in_array($button['action'] ?? '', self::BUTTON_ACTIONS, true) ? $button['action'] : 'close',
                'url' => ($button['url'] ?? null) ?: null,
                'route' => ($button['route'] ?? null) ?: null,
            ];
        }

        return $buttons;
    }

    /**
     * @return array{bgColor: ?string, titleColor: ?string, bodyColor: ?string, size: string, displayStyle: string, showClose: bool, rounded: bool, autoCloseSeconds: ?int, mandatory: bool}
     */
    public function normalizedDesign(): array
    {
        $design = is_array($this->design) ? $this->design : [];
        $auto = (int) ($design['autoCloseSeconds'] ?? 0);

        return [
            'bgColor' => ($design['bgColor'] ?? null) ?: null,
            'titleColor' => ($design['titleColor'] ?? null) ?: null,
            'bodyColor' => ($design['bodyColor'] ?? null) ?: null,
            'size' => in_array($design['size'] ?? '', self::SIZES, true) ? $design['size'] : 'medium',
            'displayStyle' => in_array($design['displayStyle'] ?? '', self::DISPLAY_STYLES, true)
                ? $design['displayStyle']
                : 'bottom_sheet',
            'showClose' => array_key_exists('showClose', $design) ? (bool) $design['showClose'] : true,
            'rounded' => array_key_exists('rounded', $design) ? (bool) $design['rounded'] : true,
            'autoCloseSeconds' => $auto > 0 ? $auto : null,
            'mandatory' => ! empty($design['mandatory']),
        ];
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'popupType' => $this->popupType(),
            'title' => $this->title,
            'body' => $this->body,
            'imageUrl' => $this->image_url,
            'buttons' => $this->normalizedButtons(),
            'design' => $this->normalizedDesign(),
            'targeting' => is_array($this->targeting) ? $this->targeting : (object) [],
            'priority' => (int) $this->priority,
            'status' => $this->effectiveStatus(),
            'storedStatus' => $this->status,
            'startsAt' => optional($this->starts_at)->toIso8601String(),
            'endsAt' => optional($this->ends_at)->toIso8601String(),
            'audience' => $this->audience,
            'isActive' => (bool) $this->is_active,
            'frequency' => $this->frequency,
            'frequencyValue' => $this->frequency_value,
            'viewsCount' => (int) $this->views_count,
            'dismissalsCount' => (int) $this->dismissals_count,
            'clicksCount' => (int) $this->clicks_count,
            'releaseNotes' => $this->release_notes,
            'androidUrl' => $this->android_url,
            'iosUrl' => $this->ios_url,
            'latestVersion' => $this->latest_version,
            'minVersion' => $this->min_version,
            'userIds' => $this->relationLoaded('users')
                ? $this->users->pluck('id')->map(fn ($id) => (int) $id)->values()->all()
                : $this->users()->pluck('users.id')->map(fn ($id) => (int) $id)->values()->all(),
            'createdAt' => optional($this->created_at)->toIso8601String(),
            'updatedAt' => optional($this->updated_at)->toIso8601String(),
        ];
    }

    /**
     * @param  array{platform?: ?string, appVersion?: ?string}  $context
     */
    public function toClientArray(array $context = []): array
    {
        $design = $this->normalizedDesign();
        $mandatory = $this->isMandatoryFor($context['appVersion'] ?? null);
        $design['mandatory'] = $mandatory;

        $payload = [
            'id' => $this->id,
            'type' => $this->popupType(),
            'title' => $this->title,
            'body' => $this->body,
            'imageUrl' => $this->image_url,
            'buttons' => $this->normalizedButtons(),
            'design' => $design,
            'mandatory' => $mandatory,
            'priority' => (int) $this->priority,
            'startsAt' => optional($this->starts_at)->toIso8601String(),
            'endsAt' => optional($this->ends_at)->toIso8601String(),
            'frequency' => $this->frequency,
            'frequencyValue' => $this->frequency_value,
        ];

        if ($this->popupType() === 'app_update') {
            $payload += [
                'releaseNotes' => $this->release_notes,
                'androidUrl' => $this->android_url,
                'iosUrl' => $this->ios_url,
                'latestVersion' => $this->latest_version,
                'minVersion' => $this->minSupportedVersion(),
            ];
        }

        return $payload;
    }
}
