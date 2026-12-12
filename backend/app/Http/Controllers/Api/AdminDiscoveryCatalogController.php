<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Support\DiscoveryCatalog;
use App\Support\DiscoveryRanking;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminDiscoveryCatalogController extends Controller
{
    public function show()
    {
        return response()->json([
            'catalog' => DiscoveryCatalog::current(),
            'defaults' => DiscoveryCatalog::defaults(),
            'sortStrategies' => DiscoveryCatalog::SORT_STRATEGIES,
            'tabGroups' => DiscoveryCatalog::TAB_GROUPS,
            'ranking' => DiscoveryRanking::settings(),
        ]);
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'interests' => 'required|array|list|max:100',
            'interests.*' => 'array:key,label',
            'interests.*.key' => 'required|string|max:60|distinct:ignore_case',
            'interests.*.label' => 'required|string|max:60|distinct:ignore_case',
            'sorts' => 'required|array|list|max:30',
            'sorts.*' => 'array:key,label,strategy',
            'sorts.*.key' => 'required|string|max:50|alpha_dash:ascii|distinct:ignore_case',
            'sorts.*.label' => 'required|string|max:40|distinct:ignore_case',
            'sorts.*.strategy' => ['required', Rule::in(array_keys(DiscoveryCatalog::SORT_STRATEGIES))],
            'tabs' => 'required|array|list|max:30',
            'tabs.*' => 'array:key,label,interest,group',
            'tabs.*.key' => 'required|string|max:50|alpha_dash:ascii|distinct:ignore_case',
            'tabs.*.label' => 'required|string|max:40|distinct:ignore_case',
            'tabs.*.interest' => 'present|nullable|string|max:60',
            'tabs.*.group' => ['sometimes', 'required', Rule::in(array_keys(DiscoveryCatalog::TAB_GROUPS))],
        ]);

        foreach (['interests', 'tabs'] as $group) {
            foreach ($data[$group] as $item) {
                if (DiscoveryCatalog::isRetired($item['key']) || DiscoveryCatalog::isRetired($item['label'])) {
                    throw ValidationException::withMessages([$group => 'This option is no longer available.']);
                }
            }
        }

        $current = DiscoveryCatalog::current();
        foreach ($current as $group => $options) {
            if (array_diff(array_column($options, 'key'), array_column($data[$group], 'key'))) {
                throw ValidationException::withMessages([$group => 'Keep the existing entries when saving changes. Reload if another admin added entries.']);
            }
        }

        $defaults = DiscoveryCatalog::defaults();
        $sorts = array_column($defaults['sorts'], 'strategy', 'key');
        foreach ($data['sorts'] as &$sort) {
            if (isset($sorts[$sort['key']])) {
                $sort['strategy'] = $sorts[$sort['key']];
            } elseif (! str_starts_with($sort['key'], 'custom_')) {
                throw ValidationException::withMessages(['sorts' => 'New sorting options require a custom key.']);
            }
        }
        unset($sort);

        $interests = array_column($data['interests'], 'key');
        $tabs = array_column($current['tabs'], null, 'key');
        $builtInTabs = array_column($defaults['tabs'], null, 'key');
        foreach ($data['tabs'] as &$tab) {
            $key = $tab['key'];
            if (! isset($builtInTabs[$key]) && ! str_starts_with($key, 'custom_')) {
                throw ValidationException::withMessages(['tabs' => 'New listing tabs require a custom key.']);
            }
            if ($tab['interest'] !== null && ! in_array($tab['interest'], $interests, true)) {
                throw ValidationException::withMessages(['tabs' => 'Choose an existing interest for each listing tab.']);
            }
            $tab['group'] ??= $tabs[$key]['group'] ?? 'all';
        }
        unset($tab);

        $rankingRules = ['ranking' => 'sometimes|required|array:'.implode(',', array_keys(DiscoveryRanking::DEFAULTS))];
        foreach (DiscoveryRanking::DEFAULTS as $key => $default) {
            $rankingRules["ranking.$key"] = match ($key) {
                'fallback' => 'required_with:ranking|boolean',
                'initial', 'batch' => 'required_with:ranking|integer|min:1|max:80',
                'rotation' => 'required_with:ranking|integer|min:0|max:168',
                default => 'required_with:ranking|integer|min:0|max:1000',
            };
        }
        $ranking = $request->validate($rankingRules);
        $settings = ['discovery_catalog' => json_encode($data, JSON_THROW_ON_ERROR)];
        if (isset($ranking['ranking'])) {
            $values = $ranking['ranking'];
            foreach (DiscoveryRanking::DEFAULTS as $key => $default) {
                $values[$key] = is_bool($default) ? (bool) $values[$key] : (int) $values[$key];
            }
            $settings['discovery_ranking'] = json_encode($values, JSON_THROW_ON_ERROR);
        }
        AppSetting::putMany($settings);

        return $this->show();
    }
}
