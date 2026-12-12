<?php

namespace App\Support;

use App\Models\AppSetting;

class DiscoveryCatalog
{
    public const TAB_GROUPS = [
        'all' => 'All eligible members',
        'premium' => 'Online rated members available to call',
        'five_star' => '5-star rated members',
        'top_earning' => 'Highest-earning members',
        'online' => 'Online now',
        'nearby' => 'Nearby members',
        'single' => 'Single members',
        'married' => 'Married members',
        'verified' => 'Verified members',
    ];

    public const SORT_STRATEGIES = [
        'matched_language' => 'Matched language',
        'recently_active' => 'Recently active',
        'top_rated' => 'Top rated',
        'nearest' => 'Nearest',
    ];

    public static function defaults(): array
    {
        $interests = [
            'Travel', 'Cooking', 'Music', 'Fitness', 'Reading', 'Art', 'Movies', 'Hiking',
            'Photography', 'Yoga', 'Coffee', 'Gaming', 'Dance', 'Volunteering', 'Design',
            'Pets', 'Fashion', 'Food', 'Real Direct',
        ];
        $tabs = [
            'all' => 'All', 'premium' => 'Premium',
            'online' => 'Online', 'nearby' => 'Nearby', 'single' => 'Single', 'new' => 'Verified', 'real' => 'Real',
        ];

        return [
            'interests' => array_map(fn ($name) => ['key' => $name, 'label' => $name], $interests),
            'sorts' => array_map(fn ($key) => ['key' => $key, 'label' => self::SORT_STRATEGIES[$key], 'strategy' => $key],
                ['matched_language', 'recently_active', 'top_rated']),
            'tabs' => array_map(fn ($key, $label) => [
                'key' => $key,
                'label' => $label,
                'group' => $key === 'new' ? 'verified' : (isset(self::TAB_GROUPS[$key]) ? $key : 'all'),
                'interest' => $key === 'real' ? 'Real Direct' : null,
            ], array_keys($tabs), $tabs),
        ];
    }

    public static function current(): array
    {
        $stored = json_decode((string) AppSetting::getValue('discovery_catalog'), true);

        $catalog = array_replace(self::defaults(), is_array($stored) ? $stored : []);
        foreach (['interests' => 'Real Direct', 'tabs' => 'real'] as $group => $key) {
            if (! in_array($key, array_column($catalog[$group], 'key'), true)) {
                $catalog[$group][] = collect(self::defaults()[$group])->firstWhere('key', $key);
            }
        }
        $catalog['interests'] = array_values(array_filter($catalog['interests'], fn ($item) =>
            ! self::isRetired($item['key']) && ! self::isRetired($item['label'])));
        $catalog['tabs'] = array_values(array_filter($catalog['tabs'], fn ($tab) =>
            ! self::isRetired($tab['key']) && ! self::isRetired($tab['label']) && ! self::isRetired($tab['interest'])));
        $defaultGroups = array_column(self::defaults()['tabs'], 'group', 'key');
        $catalog['tabs'] = array_map(function ($tab) use ($defaultGroups) {
            $group = trim((string) ($tab['group'] ?? ''));
            // Stored admin catalogs often omit group or leave it blank; restore built-in mapping.
            $tab['group'] = $group !== '' ? $group : ($defaultGroups[$tab['key']] ?? 'all');

            return $tab;
        }, $catalog['tabs']);

        return $catalog;
    }

    public static function isRetired(?string $value): bool
    {
        return in_array(strtolower(trim($value ?? '')), ['real meet', 'real_meet'], true);
    }

    public static function labelsFor(array $interests): array
    {
        return array_intersect_key(array_column(self::current()['interests'], 'label', 'key'), array_flip(array_filter($interests, 'is_string')));
    }
}
