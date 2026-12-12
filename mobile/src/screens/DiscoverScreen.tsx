import { isRetiredInterest } from '../utils/interests';
import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppState,
  type AppStateStatus,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { RouteProp, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchDiscover, fetchDiscoverMatchCount, fetchDiscoverPresence, initialDiscoverParams, likeProfile, passProfile, type DiscoverParams, type ListingOptions } from '../api/discover';
import { isApiError } from '../api/client';
import { AppTopBar } from '../components/AppTopBar';
import { Chip } from '../components/Chip';
import {
  LocationPermissionSheet,
  type LocationChoice,
} from '../components/LocationPermissionSheet';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import { EmptyState } from '../components/EmptyState';
import { ReportMemberDialog, type ReportTarget } from '../components/ReportMemberDialog';
import { ProfileActionSheet } from '../components/ProfileActionSheet';
import { ProfileCard } from '../components/ProfileCard';
import { DualAgeStepper, RangeStepper } from '../components/RangeStepper';
import { useAuth } from '../context/AuthContext';
import type { AppStackParamList, AppTabParamList } from '../navigation/types';
import type { ProfileCard as Profile } from '../types';
import { promptBeforePaidAction } from '../utils/coinAlerts';
import { manCanAccess, type TalkAction } from '../utils/talkAccess';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import {
  enableDeviceLocation,
  getLocationPromptState,
  setLocationPromptState,
  skipWithIpLocation,
} from '../services/locationOnboarding';
import { colors, radius, shared, spacing } from '../theme/styles';

const DEFAULT_LISTING: ListingOptions = {
  tabs: [
    { key: 'all', label: 'All' },
    { key: 'premium', label: 'Premium' },
    { key: 'online', label: 'Online' },
    { key: 'nearby', label: 'Nearby' },
    { key: 'single', label: 'Single' },
    { key: 'new', label: 'Verified' },
    { key: 'real', label: 'Real' },
  ],
  sorts: [
    { key: 'matched_language', label: 'Matched language' },
    { key: 'recently_active', label: 'Recently active' },
    { key: 'top_rated', label: 'Top rated' },
    { key: 'nearest', label: 'Nearest' },
  ],
};

const DISCOVERY_LANGUAGES = [
  'Malayalam', 'Hindi', 'Kannada', 'Tamil', 'English',
];

const SERVICE_OPTIONS = [
  { key: 'video', label: 'Video call', icon: 'videocam' as const },
  { key: 'audio', label: 'Audio call', icon: 'call' as const },
  { key: 'message', label: 'Message', icon: 'chatbubble' as const },
] as const;

type DiscoverService = (typeof SERVICE_OPTIONS)[number]['key'];
const defaultServices = SERVICE_OPTIONS.map(({ key }) => key);
const DISTANCE_UNLIMITED = 500;

export function DiscoverScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<AppTabParamList, 'Home'>>();
  const { user, refresh } = useAuth();
  const tabClearance = useTabBarClearance();
  const [locationSheetVisible, setLocationSheetVisible] = useState(false);
  const [locationSheetBusy, setLocationSheetBusy] = useState(false);
  const locationPromptChecked = useRef(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [likedIds, setLikedIds] = useState<Record<number, boolean>>({});
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  useLayoutEffect(() => {
    focusedRef.current = focused;
  }, [focused]);

  const [query, setQuery] = useState<DiscoverParams>(initialDiscoverParams);
  const filter = query.filter ?? initialDiscoverParams.filter;
  const [languageSelection, setLanguageSelection] = useState<string[] | null>(null);
  const [listing, setListing] = useState(DEFAULT_LISTING);
  const activeTab = listing.tabs.find((tab) => tab.key === filter);
  const activeGroup = activeTab?.group ?? filter;
  const matchingLanguages = user?.prefLanguages?.length ? user.prefLanguages : user?.languages ?? [];
  const languageOptions = DISCOVERY_LANGUAGES;
  const selectedLanguages = languageSelection ?? matchingLanguages;
  const hasLanguageOverride = selectedLanguages.length !== matchingLanguages.length
    || selectedLanguages.some(language => !matchingLanguages.includes(language));
  const [ageMin, setAgeMin] = useState<number>(initialDiscoverParams.age_min);
  const [ageMax, setAgeMax] = useState<number>(initialDiscoverParams.age_max);
  const [distance, setDistance] = useState<number | 'anywhere'>(initialDiscoverParams.distance);
  const [services, setServices] = useState<DiscoverService[]>(defaultServices);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftSort, setDraftSort] = useState(String(initialDiscoverParams.sort));
  const [matchTotal, setMatchTotal] = useState<number | null>(null);
  const [draftMatchTotal, setDraftMatchTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [menuProfile, setMenuProfile] = useState<Profile | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const cachedResults = useRef(new Map<string, { profiles: Profile[]; cursor: string | null; matchTotal?: number | null }>());
  const activeRequest = useRef<{ key: string; sequence: number } | null>(null);
  const loadSequence = useRef(0);
  const countSequence = useRef(0);
  const [displayedKey, setDisplayedKey] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<'retry' | 'expired' | null>(null);
  const paging = useRef(false);
  const visibleIds = useRef<number[]>([]);
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: Profile }[] }) => {
    visibleIds.current = viewableItems.map(({ item }) => item.id);
  }, []);
  const queryKey = JSON.stringify([user?.id, user?.city, user?.district, user?.state, user?.country,
    user?.prefLanguages, user?.languages, query]);

  const load = useCallback(async (force = false) => {
    if (activeRequest.current?.key === queryKey) return;

    const sequence = ++loadSequence.current;
    setError('');
    setPageError(null);
    setDisplayedKey(queryKey);
    const cached = cachedResults.current.get(queryKey);
    setProfiles(cached?.profiles ?? []);
    if (cached?.matchTotal != null) setMatchTotal(cached.matchTotal);
    activeRequest.current = { key: queryKey, sequence };
    setLoading(!cached);
    try {
      const result = await fetchDiscover(query, force);
      if (sequence !== loadSequence.current) return;
      cachedResults.current.delete(queryKey);
      cachedResults.current.set(queryKey, {
        profiles: result.profiles,
        cursor: result.nextCursor ?? null,
        matchTotal: result.matchTotal ?? null,
      });
      if (cachedResults.current.size > 12) {
        const oldest = cachedResults.current.keys().next().value;
        if (oldest !== undefined) cachedResults.current.delete(oldest);
      }
      setProfiles(result.profiles);
      if (typeof result.matchTotal === 'number') setMatchTotal(result.matchTotal);
      if (result.listing) {
        setListing({
          ...result.listing,
          tabs: result.listing.tabs.filter(tab => !isRetiredInterest(tab.key) && !isRetiredInterest(tab.label)),
          sorts: result.listing.sorts?.length ? result.listing.sorts : DEFAULT_LISTING.sorts,
        });
      }
    } catch (cause) {
      if (focusedRef.current && sequence === loadSequence.current) {
        setError(appErrorMessage(cause, 'Could not load profiles.'));
      }
    } finally {
      if (sequence === loadSequence.current) {
        activeRequest.current = null;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [query, queryKey]);

  const loadMore = useCallback(async () => {
    const page = cachedResults.current.get(queryKey);
    if (!page?.cursor || paging.current || activeRequest.current || displayedKey !== queryKey) return;
    paging.current = true;
    setPageError(null);
    setLoadingMore(true);
    const sequence = loadSequence.current;
    try {
      const result = await fetchDiscover({ ...query, cursor: page.cursor });
      if (sequence !== loadSequence.current) return;
      const seen = new Set(page.profiles.map(({ id }) => id));
      const additional = result.profiles.filter(({ id }) => !seen.has(id));
      page.profiles = [...page.profiles, ...additional];
      page.cursor = result.nextCursor ?? null;
      setProfiles(current => [...current, ...additional]);
    } catch (cause) {
      if (sequence === loadSequence.current) setPageError(isApiError(cause) && cause.status === 409 ? 'expired' : 'retry');
    } finally {
      paging.current = false;
      setLoadingMore(false);
    }
  }, [displayedKey, query, queryKey]);

  // First Home visit: apply approximate IP city silently — no permission popup.
  useEffect(() => {
    if (!focused || !user?.id || locationPromptChecked.current) return;
    locationPromptChecked.current = true;
    let active = true;
    void (async () => {
      const state = await getLocationPromptState(user.id);
      if (!active) return;
      if (state !== 'pending' || user.locationSource === 'gps') return;
      if (user.city || user.district) {
        await setLocationPromptState(user.id, 'skipped');
        return;
      }
      try {
        await skipWithIpLocation().catch(() => false);
        if (!active) return;
        await setLocationPromptState(user.id, 'skipped');
        await refresh().catch(() => undefined);
        void load(true);
      } catch {
        /* keep browsing without a blocking sheet */
      }
    })();
    return () => {
      active = false;
    };
  }, [focused, load, refresh, user?.city, user?.district, user?.id, user?.locationSource]);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    let pending = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = async () => {
      if (pending || !visibleIds.current.length || AppState.currentState !== 'active') return;
      pending = true;
      try {
        const { presence } = await fetchDiscoverPresence(visibleIds.current);
        if (!active) return;
        const updates = new Map(presence.map((row) => [row.id, row]));
        setProfiles((current) =>
          current.map((row) => (updates.has(row.id) ? { ...row, ...updates.get(row.id) } : row)),
        );
      } catch {
        // Keep the last displayed status until the next successful check.
      } finally {
        pending = false;
      }
    };

    const start = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        void tick();
      }, 20_000);
      void tick();
    };

    const onAppState = (state: AppStateStatus) => {
      if (state === 'active') {
        start();
        return;
      }
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    start();
    const sub = AppState.addEventListener('change', onAppState);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [focused, queryKey]);

  useEffect(() => {
    if (!focused) return;
    const frame = requestAnimationFrame(() => {
      if (route.params?.focusPremium) {
        setQuery(current => current.filter === 'premium' ? current : { ...current, filter: 'premium' });
        navigation.setParams({ focusPremium: undefined } as never);
      } else {
        void load();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focused, load, navigation, route.params?.focusPremium]);

  // Soft refresh when returning from background so new/online members appear without a full remount.
  useEffect(() => {
    if (!focused) return;
    let backgroundAt = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        backgroundAt = Date.now();
        return;
      }
      if (backgroundAt && Date.now() - backgroundAt >= 30_000) {
        void load(true);
      }
      backgroundAt = 0;
    });
    return () => sub.remove();
  }, [focused, load]);

  const onConfirmLocationChoice = useCallback(
    async (choice: LocationChoice) => {
      if (!user?.id || locationSheetBusy) return;
      setLocationSheetBusy(true);
      try {
        if (choice === 'device') {
          const ok = await enableDeviceLocation();
          await setLocationPromptState(user.id, ok ? 'enabled' : 'skipped');
          if (!ok) {
            await skipWithIpLocation().catch(() => false);
          }
        } else {
          await skipWithIpLocation().catch(() => false);
          await setLocationPromptState(user.id, 'skipped');
        }
        setLocationSheetVisible(false);
        await refresh().catch(() => undefined);
        void load(true);
      } finally {
        setLocationSheetBusy(false);
      }
    },
    [load, locationSheetBusy, refresh, user?.id],
  );

  const removeProfile = (id: number) => {
    setProfiles(current => current.filter(profile => profile.id !== id));
    for (const result of cachedResults.current.values()) {
      result.profiles = result.profiles.filter(profile => profile.id !== id);
    }
  };

  const openTalk = (action: TalkAction, profile: Profile) => {
    // Men can open chat freely; coins are checked when sending. Calls need balance.
    if (action !== 'chat' && user?.gender === 'Man' && !manCanAccess(user, action)) {
      navigation.navigate('TalkPay', {
        action: action === 'chat-image' ? 'chat' : action,
        profileId: profile.id,
        profileName: profile.name,
      });
      return;
    }
    if (action === 'chat') {
      void likeProfile(profile.id).catch(reportAppFailure);
      navigation.navigate('ChatThread', {
        id: profile.conversationId || undefined,
        profileId: profile.id,
        name: profile.name,
      });
      return;
    }
    if (user?.gender === 'Man' && promptBeforePaidAction(Number(user.coins), navigation, action, {
      profileId: profile.id, profileName: profile.name,
    }, () => navigation.push('Call', {
      kind: action === 'call' ? 'audio' : 'video', profileId: profile.id, profileName: profile.name,
    }))) return;
    navigation.push('Call', {
      kind: action === 'call' ? 'audio' : 'video',
      profileId: profile.id,
      profileName: profile.name,
    });
  };

  const openProfile = useCallback(
    (item: Profile) => {
      navigation.navigate('ProfileDetail', {
        id: item.id,
        name: item.name,
        photo: item.photos?.[0],
        age: item.age,
        city: item.city,
        preview: item,
      });
    },
    [navigation],
  );

  const renderProfile = useCallback(
    ({ item }: { item: Profile }) => (
      <ProfileCard
        profile={item}
        liked={!!likedIds[item.id]}
        style={styles.card}
        onPress={() => openProfile(item)}
        onLike={() => {
          setLikedIds((s) => ({ ...s, [item.id]: !s[item.id] }));
          void likeProfile(item.id).catch(reportAppFailure);
        }}
        onDislike={() => {
          removeProfile(item.id);
          void passProfile(item.id).catch(reportAppFailure);
        }}
        onReport={() => setMenuProfile(item)}
        onChat={() => void openTalk('chat', item)}
        onCall={() => void openTalk('call', item)}
        onVideo={() => void openTalk('video', item)}
      />
    ),
    [likedIds, openProfile],
  );

  const buildDraftParams = useCallback((): DiscoverParams => ({
    ...query,
    sort: draftSort || query.sort,
    languages: hasLanguageOverride ? selectedLanguages.join(',') || 'All' : undefined,
    age_min: ageMin,
    age_max: ageMax,
    distance,
    services: services.length === SERVICE_OPTIONS.length ? undefined : services.join(','),
  }), [ageMax, ageMin, distance, draftSort, hasLanguageOverride, query, selectedLanguages, services]);

  const applyFilters = () => {
    setFiltersOpen(false);
    setQuery(buildDraftParams());
  };

  const resetFilters = () => {
    setLanguageSelection(null);
    setAgeMin(initialDiscoverParams.age_min);
    setAgeMax(initialDiscoverParams.age_max);
    setDistance(initialDiscoverParams.distance);
    setServices(defaultServices);
    setDraftSort(String(initialDiscoverParams.sort));
    setFiltersOpen(false);
    setQuery(current => ({ ...initialDiscoverParams, q: current.q, filter: current.filter }));
  };

  const activeFilterCount =
    (hasLanguageOverride ? 1 : 0) +
    (ageMin !== initialDiscoverParams.age_min || ageMax !== initialDiscoverParams.age_max ? 1 : 0) +
    (distance !== 'anywhere' ? 1 : 0) +
    (services.length !== SERVICE_OPTIONS.length ? 1 : 0) +
    (String(query.sort || initialDiscoverParams.sort) !== String(initialDiscoverParams.sort) ? 1 : 0);

  useEffect(() => {
    if (!filtersOpen) {
      setDraftMatchTotal(matchTotal);
      return;
    }
    const sequence = ++countSequence.current;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = await fetchDiscoverMatchCount(buildDraftParams());
          if (sequence !== countSequence.current) return;
          if (typeof result.matchTotal === 'number') setDraftMatchTotal(result.matchTotal);
        } catch {
          /* keep last known count */
        }
      })();
    }, 320);
    return () => clearTimeout(timer);
  }, [buildDraftParams, filtersOpen, matchTotal]);

  useEffect(() => {
    if (filtersOpen) setDraftSort(String(query.sort || initialDiscoverParams.sort));
  }, [filtersOpen, query.sort]);

  const applySearch = useCallback((value: string) => {
    const next = value.trim() || undefined;
    setQuery(current => current.q === next ? current : { ...current, q: next });
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = setTimeout(() => applySearch(q), 300);
    return () => clearTimeout(timer);
  }, [applySearch, q, searchOpen]);

  const visibleProfiles = displayedKey === queryKey ? profiles : [];
  const waitingForProfiles = loading || (displayedKey !== queryKey && !visibleProfiles.length);

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <View style={styles.header}>
        <View style={styles.toolbar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            style={styles.chipsScroll}
          >
            {listing.tabs.map((f) => (
              <Chip
                key={f.key}
                label={f.label}
                discover
                selected={filter === f.key}
                onPress={() => setQuery(current => current.filter === f.key ? current : { ...current, filter: f.key })}
              />
            ))}
          </ScrollView>

          <View style={styles.toolbarActions}>
            <Pressable
              style={[styles.iconBtn, searchOpen && styles.iconBtnOn]}
              onPress={() => {
                if (searchOpen) {
                  setQ('');
                  applySearch('');
                }
                setSearchOpen(!searchOpen);
                setFiltersOpen(false);
              }}
              accessibilityLabel="Search"
            >
              <Ionicons
                name="search"
                size={18}
                color={searchOpen ? colors.white : colors.heading}
              />
            </Pressable>

            <Pressable
              style={[styles.iconBtn, filtersOpen && styles.iconBtnOn]}
              onPress={() => {
                setFiltersOpen((o) => !o);
                setSearchOpen(false);
              }}
              accessibilityLabel="Filters"
            >
              <Ionicons
                name="options-outline"
                size={18}
                color={filtersOpen ? colors.white : colors.heading}
              />
              {activeFilterCount > 0 ? (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        </View>

        {searchOpen ? (
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={colors.muted} style={styles.searchIcon} />
            <TextInput
              style={styles.search}
              placeholder="Search names, cities, interests"
              placeholderTextColor={colors.softText}
              value={q}
              onChangeText={setQ}
              onSubmitEditing={() => applySearch(q)}
              returnKeyType="search"
              autoFocus
            />
            {q ? (
              <Pressable
                style={styles.clearSearch}
                onPress={() => {
                  setQ('');
                  applySearch('');
                }}
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {activeGroup === 'nearby' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change city or enable location"
            onPress={() => setLocationSheetVisible(true)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
          >
            <Ionicons name="location-outline" size={18} color={colors.accentBright} />
            <Text style={{ color: colors.heading }}>
              {user?.city || user?.district
                ? `Near ${user?.city || user?.district} · Change city`
                : 'Choose your city'}
            </Text>
          </Pressable>
        ) : null}
        {waitingForProfiles && <Text style={styles.count}>Loading…</Text>}
        {error ? <Text style={shared.fieldError}>{error}</Text> : null}
      </View>

      <Modal visible={filtersOpen} transparent animationType="fade" onRequestClose={() => setFiltersOpen(false)}>
        <Pressable style={styles.filterBackdrop} onPress={() => setFiltersOpen(false)} accessibilityLabel="Dismiss filters">
          <Pressable
            style={[
              styles.filterSheet,
              {
                width: Math.min(windowWidth - 16, 440),
                paddingBottom: Math.max(insets.bottom, 10) + 8,
              },
            ]}
            onPress={(e) => e.stopPropagation?.()}
          >
            <View style={styles.filterHandle} />
            <View style={styles.filterHead}>
              <View style={styles.filterHeadIcon}>
                <Ionicons name="options-outline" size={16} color={colors.accentBright} />
              </View>
              <View style={styles.filterHeadCopy}>
                <Text style={styles.filterTitle}>Sort & Filters</Text>
                <Text style={styles.filterMatchCount}>
                  {typeof draftMatchTotal === 'number'
                    ? `${draftMatchTotal} users available`
                    : 'Updating count…'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close filters"
                style={styles.filterCloseBtn}
                onPress={() => setFiltersOpen(false)}
              >
                <Ionicons name="close" size={16} color={colors.heading} />
              </Pressable>
            </View>

            <View style={styles.filterBody}>
              <MultiSelectDropdown
                label={hasLanguageOverride ? 'Language' : 'Language (Matched first)'}
                placeholder="All languages"
                values={selectedLanguages}
                options={languageOptions}
                onChange={setLanguageSelection}
                sheetTitle="Select Languages"
                sheetSubtitle="Choose one or more languages (Matched first)"
              />

              <View style={styles.sliderRow}>
                <View style={styles.sliderCol}>
                  <DualAgeStepper
                    label="Age"
                    compact
                    minValue={ageMin}
                    maxValue={ageMax}
                    min={18}
                    max={70}
                    onChangeMin={setAgeMin}
                    onChangeMax={setAgeMax}
                  />
                </View>
                <View style={styles.sliderCol}>
                  <RangeStepper
                    label="Distance"
                    compact
                    value={distance === 'anywhere' ? DISTANCE_UNLIMITED : distance}
                    min={0}
                    max={DISTANCE_UNLIMITED}
                    step={5}
                    suffix=" km"
                    formatValue={(value) => (
                      value >= DISTANCE_UNLIMITED ? '0 – Anywhere' : `0 – ${value} km`
                    )}
                    onChange={(value) => {
                      setDistance(value >= DISTANCE_UNLIMITED ? 'anywhere' : Math.max(5, value));
                    }}
                  />
                </View>
              </View>

              <View style={styles.filterSection}>
                <Text style={styles.filterLabel}>Services</Text>
                <View style={styles.serviceRow}>
                  {SERVICE_OPTIONS.map(({ key, label, icon }) => {
                    const selected = services.includes(key);
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={[styles.serviceChip, selected && styles.serviceChipOn]}
                        onPress={() => setServices((current) => current.includes(key)
                          ? current.length > 1 ? current.filter((service) => service !== key) : current
                          : [...current, key])}
                      >
                        <Ionicons
                          name={icon}
                          size={14}
                          color={selected ? '#2a0a14' : colors.heading}
                        />
                        <Text style={[styles.serviceChipText, selected && styles.serviceChipTextOn]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.filterActions}>
              <Pressable style={styles.applyBtn} onPress={applyFilters}>
                <Ionicons name="checkmark" size={16} color="#2a0a14" />
                <Text style={styles.applyText}>Apply</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.resetFiltersBtn} onPress={resetFilters}>
                <Ionicons name="refresh" size={15} color={colors.accentBright} />
                <Text style={styles.resetFiltersText}>Reset</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {waitingForProfiles && !visibleProfiles.length ? (
        <View style={[styles.list, { paddingBottom: tabClearance, gap: 12, paddingHorizontal: spacing.lg }]}>
          {[0, 1, 2].map((slot) => (
            <View key={slot} style={styles.cardSkeleton} accessibilityLabel="Loading profiles" />
          ))}
        </View>
      ) : (
        <FlatList
          data={visibleProfiles}
          onViewableItemsChanged={onViewableItemsChanged}
          onEndReached={() => { if (!pageError) void loadMore(); }}
          onEndReachedThreshold={0.45}
          ListFooterComponent={loadingMore ? <View accessibilityLabel="Loading more profiles" style={styles.pageSkeleton} /> : pageError ? (
            <Pressable accessibilityRole="button" onPress={() => void (pageError === 'expired' ? load(true) : loadMore())}>
              <Text style={shared.fieldError}>{pageError === 'expired' ? 'Refresh listing' : 'Retry loading more profiles'}</Text>
            </Pressable>
          ) : undefined}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
          initialNumToRender={5}
          maxToRenderPerBatch={3}
          windowSize={7}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(true);
              }}
              tintColor={colors.accent}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title={
                activeGroup === 'premium'
                  ? 'No available rated members'
                  : activeTab ? `No matches in ${activeTab.label}` : 'No matching profiles found'
              }
              message={
                activeGroup === 'premium'
                  ? 'No rated members match your language and filters and are free to call right now.'
                  : activeGroup === 'nearby'
                    ? 'Nearby uses your saved city. Try a wider age range or another language.'
                    : 'No members match your language and current filters. Try a wider age range or distance.'
              }
            />
          }
          renderItem={renderProfile}
        />
      )}

      <ProfileActionSheet
        visible={!!menuProfile}
        name={menuProfile?.name || 'Profile'}
        onClose={() => setMenuProfile(null)}
        onReport={() => {
          if (menuProfile) setReportTarget(menuProfile);
          setMenuProfile(null);
        }}
        onRemove={() => {
          const id = menuProfile?.id;
          setMenuProfile(null);
          if (id == null) return;
          removeProfile(id);
          void passProfile(id).catch(reportAppFailure);
        }}
      />
      {reportTarget ? (
        <ReportMemberDialog target={reportTarget} onClose={() => setReportTarget(null)}
          onReported={() => removeProfile(reportTarget.id)} />
      ) : null}
      <LocationPermissionSheet
        visible={locationSheetVisible}
        busy={locationSheetBusy}
        suggestedCity={user?.city || user?.district || null}
        onConfirm={(choice) => void onConfirmLocationChoice(choice)}
        onClose={() => setLocationSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pageSkeleton: { minHeight: 120, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' },
  cardSkeleton: {
    minHeight: 168,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  chipsScroll: {
    flex: 1,
    minWidth: 0,
  },
  chips: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnOn: {
    backgroundColor: colors.accent,
    borderColor: 'transparent',
  },
  filterBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.plumMid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  filterBadgeText: {
    color: colors.heading,
    fontSize: 10,
    fontWeight: '800',
  },
  searchWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 10,
  },
  searchIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
  },
  search: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    color: colors.text,
    paddingLeft: 40,
    paddingRight: 40,
    fontSize: 14,
  },
  clearSearch: {
    position: 'absolute',
    right: 12,
    zIndex: 1,
    padding: 4,
  },
  filterBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 10, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  filterSheet: {
    borderRadius: 22,
    paddingTop: 8,
    paddingHorizontal: 14,
    backgroundColor: '#171018',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 205, 0.16)',
  },
  filterHandle: {
    alignSelf: 'center',
    width: 36,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginBottom: 10,
  },
  filterHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  filterHeadIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.22)',
  },
  filterHeadCopy: { flex: 1, minWidth: 0, gap: 1 },
  filterTitle: { color: colors.heading, fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  filterMatchCount: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  filterCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  filterBody: { gap: 12 },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  sliderCol: { flex: 1, minWidth: 0 },
  filterActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  resetFiltersBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.accentBright,
    backgroundColor: 'rgba(255, 75, 145, 0.06)',
  },
  resetFiltersText: { color: colors.accentBright, fontWeight: '800', fontSize: 14 },
  filterSection: {
    gap: 8,
  },
  filterLabel: { color: colors.heading, fontSize: 13, fontWeight: '700' },
  serviceRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 6,
  },
  serviceChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(12, 8, 14, 0.7)',
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  serviceChipOn: {
    backgroundColor: colors.accentBright,
    borderColor: colors.accentBright,
  },
  serviceChipText: {
    color: colors.heading,
    fontSize: 11.5,
    fontWeight: '700',
  },
  serviceChipTextOn: {
    color: '#2a0a14',
  },
  applyBtn: {
    flex: 1.1,
    marginTop: 0,
    backgroundColor: colors.accentBright,
    borderRadius: radius.pill,
    minHeight: 44,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  applyText: {
    color: '#2a0a14',
    fontWeight: '800',
    fontSize: 14,
  },
  count: {
    color: colors.muted,
    fontSize: 12,
    marginBottom: 6,
    fontWeight: '600',
  },
  list: {
    paddingHorizontal: spacing.lg,
    gap: 12,
  },
  card: {
    marginBottom: 4,
  },
});
