import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState, FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView,
  StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { fetchProfile, likeProfile } from '../api/discover';
import { isApiError } from '../api/client';
import { AppTabBar } from '../components/AppTabBar';
import { AppTopBar } from '../components/AppTopBar';
import { Chip } from '../components/Chip';
import { FaceMaskOverlay } from '../components/FaceMaskOverlay';
import { ReportMemberDialog } from '../components/ReportMemberDialog';
import { useAuth } from '../context/AuthContext';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import type { AppStackParamList } from '../navigation/types';
import type { ProfileCard } from '../types';
import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import { promptBeforePaidAction } from '../utils/coinAlerts';
import { isRetiredInterest } from '../utils/interests';
import { isDefaultProfilePhoto, profileImageSource } from '../utils/profilePhotos';
import { manCanAccess } from '../utils/talkAccess';
import { colors, shared, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AppStackParamList, 'ProfileDetail'>;
type Icon = React.ComponentProps<typeof Ionicons>['name'];
type Action = 'chat' | 'call' | 'video';

const actions: { key: Action; label: string; icon: Icon }[] = [
  { key: 'chat', label: 'Chat', icon: 'chatbubble-outline' },
  { key: 'call', label: 'Audio Call', icon: 'call-outline' },
  { key: 'video', label: 'Video Call', icon: 'videocam-outline' },
];
const tabs = ['About', 'Photos', 'Interests', 'More'] as const;
const refreshInterval = 30_000;
const profileCache = new Map<number, { profile: ProfileCard; updatedAt: number }>();
const pendingProfiles = new Map<number, Promise<ProfileCard>>();
let cacheToken: string | null = null;

function useMemberProfile(id: number, token: string | null, preview: Partial<ProfileCard> | null) {
  const [profile, setProfile] = useState<Partial<ProfileCard> | null>(
    () => (cacheToken === token ? profileCache.get(id)?.profile : undefined) ?? preview,
  );
  const [ready, setReady] = useState(() => cacheToken === token && profileCache.has(id));
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    if (cacheToken !== token) {
      cacheToken = token;
      profileCache.clear();
      pendingProfiles.clear();
    }
    let active = true;
    let refreshing = false;

    const refresh = async (force = false) => {
      if (refreshing || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      const cached = profileCache.get(id);
      if (!force && cached && Date.now() - cached.updatedAt < refreshInterval) return;

      refreshing = true;
      let request = pendingProfiles.get(id);
      if (!request) {
        request = fetchProfile(id, token).then(({ profile: member }) => member);
        pendingProfiles.set(id, request);
      }
      try {
        const member = await request;
        if (cacheToken !== token) return;
        profileCache.delete(id);
        profileCache.set(id, { profile: member, updatedAt: Date.now() });
        if (profileCache.size > 8) {
          const oldest = profileCache.keys().next().value;
          if (oldest !== undefined) profileCache.delete(oldest);
        }
        if (active) {
          setProfile(member);
          setReady(true);
          setError('');
        }
      } catch (cause) {
        if (!active) return;
        if (isApiError(cause) && [403, 404].includes(cause.status)) {
          profileCache.delete(id);
          setProfile(null);
          setReady(false);
        }
        setError(appErrorMessage(cause, 'Could not load this profile.'));
      } finally {
        if (pendingProfiles.get(id) === request) pendingProfiles.delete(id);
        refreshing = false;
      }
    };

    void refresh(attempt > 0);
    const timer = setInterval(() => void refresh(), refreshInterval);
    const resume = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => {
      active = false;
      clearInterval(timer);
      resume.remove();
    };
  }, [attempt, id, token]));

  return { profile, ready, error, retry: () => { setError(''); setAttempt(value => value + 1); } };
}

const MemberPhoto = memo(function MemberPhoto({ uri, gender, masked, thumbnail }: {
  uri?: string; gender?: string | null; masked?: boolean; thumbnail?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.photoBox}>
      <Image
        source={profileImageSource(failed ? null : uri, gender)}
        contentFit="cover"
        contentPosition={thumbnail ? 'center' : 'top'}
        cachePolicy="memory-disk"
        recyclingKey={uri}
        onError={() => setFailed(true)}
        style={StyleSheet.absoluteFill}
      />
      {masked && uri && !failed ? <FaceMaskOverlay photoUri={uri} /> : null}
    </View>
  );
});

function HeroBadge({ label, icon, tint }: { label: string; icon: Icon; tint?: string }) {
  return (
    <View style={styles.badge}>
      <Ionicons name={icon} color={tint ?? colors.softText} size={12} />
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function ProfileFacts({ facts }: { facts: { icon: Icon; label: string; value?: string | null }[] }) {
  return (
    <>
      {facts.filter(fact => fact.value).map(fact => (
        <View key={fact.label} style={styles.fact}>
          <Ionicons name={fact.icon} color={colors.accentBright} size={17} />
          <Text style={styles.factLabel}>{fact.label}</Text>
          <Text style={styles.factValue}>{fact.value}</Text>
        </View>
      ))}
    </>
  );
}

export function ProfileDetailScreen(props: Props) {
  return <MemberProfile key={props.route.params.id} {...props} />;
}

function MemberProfile({ route, navigation }: Props) {
  const { id, preview, name, photo, age, city } = route.params;
  const { token, user } = useAuth();
  const initial = preview ?? (name || photo ? { id, name, age, city, photos: photo ? [photo] : [] } : null);
  const { profile, ready, error, retry } = useMemberProfile(id, token, initial);
  const { width } = useWindowDimensions();
  const heroWidth = Math.min(width - 24, 540);
  const heroHeight = Math.min(418, Math.max(285, Math.round(heroWidth * 1.03)));
  const bottom = useTabBarClearance(14);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const gallery = useRef<FlatList<string>>(null);
  const actionPending = useRef(false);
  const favouritePending = useRef(false);
  const [favourited, setFavourited] = useState(false);
  const [actionError, setActionError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [tab, setTab] = useState<typeof tabs[number]>('About');
  const [reportOpen, setReportOpen] = useState(false);
  const photos = useMemo(() => Array.from(new Set(
    (profile?.photos ?? []).filter(uri => uri.trim() && !isDefaultProfilePhoto(uri)),
  )), [profile?.photos]);
  const activePhoto = Math.max(0, Math.min(photoIndex, photos.length - 1));

  useFocusEffect(useCallback(() => { actionPending.current = false; }, []));
  useEffect(() => {
    gallery.current?.scrollToOffset({ offset: activePhoto * heroWidth, animated: false });
  // Re-align after rotation or a refreshed gallery removes the selected photo.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroWidth, photos.length]);

  const goToPhoto = (index: number, animated = true) => {
    if (index < 0 || index >= photos.length) return;
    setPhotoIndex(index);
    gallery.current?.scrollToOffset({ offset: index * heroWidth, animated });
  };
  const onPhotoScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPhotoIndex(Math.round(event.nativeEvent.contentOffset.x / heroWidth));
  };

  const peerIsWoman = profile?.gender?.toLowerCase() === 'woman';
  const available: Record<Action, boolean> = {
    chat: ready && (!peerIsWoman || !!profile?.chat),
    call: ready && !profile?.busy && (!peerIsWoman || !!profile?.voice),
    video: ready && !profile?.busy && (!peerIsWoman || !!profile?.video),
  };
  const isFavourite = favourited || !!profile?.likedByMe;
  const saveFavourite = async () => {
    if (favouritePending.current || isFavourite || !ready || id === user?.id) return;
    favouritePending.current = true;
    setFavourited(true);
    setActionError('');
    try {
      await likeProfile(id);
      const cached = profileCache.get(id);
      if (cacheToken === token && cached) {
        profileCache.set(id, { ...cached, profile: { ...cached.profile, likedByMe: true } });
      }
    } catch (cause) {
      setFavourited(false);
      setActionError(appErrorMessage(cause, 'Could not save this favourite.'));
    } finally {
      favouritePending.current = false;
    }
  };

  const startAction = (action: Action) => {
    if (!available[action] || actionPending.current) return;
    const profileName = profile?.name || 'Member';
    const target = { profileId: id, profileName };
    const launch = () => {
      if (actionPending.current) return;
      actionPending.current = true;
      setActionError('');
      void likeProfile(id).catch(reportAppFailure);
      if (action === 'chat') {
        navigation.navigate('ChatThread', { id: profile?.conversationId || undefined, profileId: id, name: profileName });
      } else {
        navigation.push('Call', { ...target, kind: action === 'call' ? 'audio' : 'video' });
      }
    };

    if (action !== 'chat' && user?.gender === 'Man') {
      if (!manCanAccess(user, action)) {
        actionPending.current = true;
        navigation.navigate('TalkPay', { action, ...target });
        return;
      }
      if (promptBeforePaidAction(Number(user.coins), navigation, action, target, launch)) return;
    }
    launch();
  };

  const place = [profile?.city, profile?.distance].filter(Boolean).join(' · ');
  const relationship = [profile?.gender, profile?.maritalStatus].filter(Boolean).join(' · ');
  const interests = [...new Set(profile?.interests ?? [])].filter(interest => !isRetiredInterest(interest));
  const ownInterests = new Set(user?.interests ?? []);
  const sharedInterests = new Set(profile?.sharedInterests ?? []);
  const masked = profile?.maskOn && !profile.photoProtected;
  const rating = profile?.ratingAvg;
  const count = profile?.ratingCount ?? 0;
  const hasRating = count > 0 && rating != null;

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <ScrollView ref={scroll} style={shared.screen} contentContainerStyle={{ paddingBottom: bottom }} showsVerticalScrollIndicator={false}>
        <View style={[styles.content, { width: heroWidth }]}>
          <View style={[styles.hero, { height: heroHeight }]}>
            {photos.length > 0 ? (
              <FlatList
                ref={gallery}
                data={photos}
                horizontal
                pagingEnabled
                bounces={false}
                initialNumToRender={1}
                maxToRenderPerBatch={2}
                windowSize={3}
                scrollEnabled={photos.length > 1}
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={onPhotoScroll}
                getItemLayout={(_, index) => ({ length: heroWidth, offset: heroWidth * index, index })}
                keyExtractor={uri => uri}
                renderItem={({ item }) => (
                  <View style={{ width: heroWidth, height: heroHeight }}>
                    <MemberPhoto uri={item} gender={profile?.gender} masked={masked} />
                  </View>
                )}
              />
            ) : profile ? <MemberPhoto gender={profile.gender} /> : null}
            {profile ? (
              <LinearGradient colors={['transparent', 'rgba(23,10,18,0.42)', '#170a12']} locations={[0, 0.4, 1]} style={styles.fade} pointerEvents="none" />
            ) : null}
            <View style={styles.heroTop} pointerEvents="box-none">
              <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.circle}
                onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs')}>
                <Ionicons name="chevron-back" size={22} color={colors.white} />
              </Pressable>
              {photos.length > 1 ? <Text style={styles.counter}>{activePhoto + 1} / {photos.length}</Text> : null}
            </View>
            {photos.length > 1 ? (
              <View style={styles.arrows} pointerEvents="box-none">
                <Pressable accessibilityLabel="Previous photo" accessibilityRole="button" disabled={activePhoto === 0}
                  style={[styles.circle, activePhoto === 0 && styles.dim]} onPress={() => goToPhoto(activePhoto - 1)}>
                  <Ionicons name="chevron-back" size={19} color={colors.white} />
                </Pressable>
                <Pressable accessibilityLabel="Next photo" accessibilityRole="button" disabled={activePhoto === photos.length - 1}
                  style={[styles.circle, activePhoto === photos.length - 1 && styles.dim]} onPress={() => goToPhoto(activePhoto + 1)}>
                  <Ionicons name="chevron-forward" size={19} color={colors.white} />
                </Pressable>
              </View>
            ) : null}
            {profile ? (
              <View style={styles.heroCopy} pointerEvents="box-none">
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={2}>{profile.name || 'Member'}{profile.age != null ? `, ${profile.age}` : ''}</Text>
                  {profile.verified ? <Ionicons name="checkmark-circle" accessibilityLabel="Verified member" size={21} color="#b1ccff" /> : null}
                  <View style={styles.nameSpacer} />
                  {id !== user?.id ? (
                    <Pressable accessibilityLabel={isFavourite ? 'Saved to favourites' : 'Add to favourites'} accessibilityRole="button"
                      accessibilityState={{ selected: isFavourite, disabled: !ready || isFavourite }}
                      disabled={!ready || isFavourite} onPress={() => void saveFavourite()} style={styles.circle}>
                      <Ionicons name={isFavourite ? 'heart' : 'heart-outline'} size={22} color={isFavourite ? colors.accentBright : colors.white} />
                    </Pressable>
                  ) : null}
                </View>
                {place ? <Text style={styles.heroText} numberOfLines={2}><Ionicons name="location-outline" size={14} /> {place}</Text> : null}
                {relationship ? <Text style={styles.heroText} numberOfLines={2}>{relationship}</Text> : null}
                <View style={styles.tags}>
                  {profile.online !== undefined ? (
                    <HeroBadge label={profile.online ? 'Online' : 'Offline'} icon="ellipse" tint={profile.online ? colors.success : colors.muted} />
                  ) : null}
                  {profile.sameLanguage ? <HeroBadge label="Language match" icon="language-outline" /> : null}
                  {profile.compatibility != null ? <HeroBadge label={`${profile.compatibility}% match`} icon="heart-outline" tint="#ffa1c4" /> : null}
                  {profile.matched ? <HeroBadge label="Mutual match" icon="people-outline" /> : null}
                  {profile.newMember ? <HeroBadge label="New member" icon="sparkles-outline" /> : null}
                </View>
              </View>
            ) : <View style={styles.heroSkeleton}><View style={styles.skeletonTitle} /><View style={styles.skeletonLine} /></View>}
          </View>

          <View style={styles.actionRow}>
            {actions.map(action => {
              const locked = action.key !== 'chat' && user?.gender === 'Man' && !manCanAccess(user, action.key);
              return (
                <Pressable key={action.key} accessibilityRole="button"
                  accessibilityLabel={`${action.label}${!available[action.key] ? ' unavailable' : locked ? ', plan required' : ''}`}
                  disabled={!available[action.key]} onPress={() => startAction(action.key)}
                  style={({ pressed }) => [styles.action, action.key === 'chat' && styles.chatAction,
                    pressed && styles.pressed]}>
                  <Ionicons style={!available[action.key] && styles.dim} name={action.icon} size={20} color={action.key === 'call' ? '#8be9b0' : action.key === 'video' ? '#d4b5ff' : '#fff'} />
                  <Text style={[styles.actionLabel, !available[action.key] && styles.dim]}>{action.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {error || actionError ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Text style={shared.fieldError}>{error || actionError}</Text>
              {error ? <Pressable accessibilityRole="button" onPress={retry}><Text style={styles.link}>Retry</Text></Pressable> : null}
            </View>
          ) : null}

          {profile ? (
            <>
              {ready ? (
                <View style={styles.rating}>
                  <View style={styles.stars} importantForAccessibility="no-hide-descendants">
                    {[1, 2, 3, 4, 5].map(star => {
                      const fill = hasRating ? Number(rating) - star + 1 : 0;
                      return <Ionicons key={star} name={fill >= 0.75 ? 'star' : fill >= 0.25 ? 'star-half' : 'star-outline'} size={14} color={hasRating ? '#f5c542' : colors.muted} />;
                    })}
                  </View>
                  <Text style={styles.ratingText}>{hasRating ? `${Number(rating).toFixed(1)} · ${count} rating${count === 1 ? '' : 's'}` : 'No ratings yet'}</Text>
                </View>
              ) : <View style={styles.detailsSkeleton}><View style={styles.skeletonLine} /><View style={styles.skeletonTitle} /></View>}
              <View style={styles.tabs} accessibilityRole="tablist">
                {tabs.map(item => (
                  <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: item === tab }}
                    onPress={() => setTab(item)} style={[styles.tab, item === tab && styles.activeTab]}>
                    <Text style={[styles.tabText, item === tab && styles.activeTabText]}>{item}</Text>
                  </Pressable>
                ))}
              </View>
              {tab === 'About' ? (
                <View style={styles.panel}>
                  {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
                  {profile.why ? <Text style={styles.note}>{profile.why}</Text> : null}
                  <ProfileFacts facts={[
                    { icon: 'heart-outline', label: 'Relationship', value: profile.maritalStatus },
                    { icon: 'briefcase-outline', label: 'Work', value: profile.occupation || profile.job },
                    { icon: 'school-outline', label: 'Education', value: profile.education },
                    { icon: 'language-outline', label: 'Speaks', value: profile.languages?.join(', ') },
                  ]} />
                  {ready && !profile.bio && !profile.why && !profile.maritalStatus && !profile.occupation && !profile.job && !profile.education && !profile.languages?.length
                    ? <Text style={styles.note}>No profile details added yet.</Text> : null}
                </View>
              ) : null}
              {tab === 'Photos' ? (
                <View style={styles.panel}>
                  {photos.length ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbnails}>
                      {photos.map((uri, index) => (
                        <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`View photo ${index + 1}`}
                          accessibilityState={{ selected: activePhoto === index }}
                          onPress={() => { goToPhoto(index, false); scroll.current?.scrollTo({ y: 0, animated: true }); }}
                          style={[styles.thumbnail, activePhoto === index && styles.selectedThumbnail]}>
                          <MemberPhoto uri={uri} gender={profile.gender} masked={masked} thumbnail />
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : <Text style={styles.note}>No profile photos added yet.</Text>}
                </View>
              ) : null}
              {tab === 'Interests' ? (
                <View style={styles.panel}>
                  {interests.length ? (
                    <View style={styles.tags}>
                      {interests.map(interest => {
                        const label = profile.interestLabels?.[interest] ?? interest;
                        const shared = ownInterests.has(interest) || sharedInterests.has(label);
                        return <Chip key={interest} label={shared ? `${label} · Shared` : label} selected={shared} muted={!shared} />;
                      })}
                    </View>
                  ) : <Text style={styles.note}>No interests added yet.</Text>}
                </View>
              ) : null}
              {tab === 'More' ? (
                <View style={styles.panel}>
                  <ProfileFacts facts={[
                    { icon: 'location-outline', label: 'Region', value: [...new Set([profile.district, profile.state, profile.country].filter(Boolean))].join(', ') },
                    { icon: 'people-outline', label: 'Looking for', value: profile.connection },
                    { icon: 'time-outline', label: 'Activity', value: profile.lastActive },
                    { icon: 'videocam-outline', label: 'Video preference', value: profile.videoStyle },
                  ]} />
                  {ready ? (
                    <View style={styles.tags}>
                      {actions.filter(action => available[action.key]).map(action => <HeroBadge key={action.key} icon={action.icon} label={action.label} />)}
                    </View>
                  ) : null}
                  {ready && id !== user?.id ? (
                    <Pressable accessibilityRole="button" style={styles.report} onPress={() => setReportOpen(true)}>
                      <Ionicons name="flag-outline" size={17} color={colors.softText} />
                      <Text style={styles.link}>Report profile</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {ready && user?.gender === 'Man' && !manCanAccess(user, 'call') ? (
                <Text style={styles.note}>Recharge your INR wallet to place calls or video. Chat is free to open; each paid message charge is shown before sending.</Text>
              ) : null}
            </>
          ) : !error ? <View style={styles.detailsSkeleton}><View style={styles.skeletonTitle} /><View style={styles.skeletonLine} /></View> : null}
        </View>
      </ScrollView>
      <AppTabBar onSelect={screen => navigation.popTo('Tabs', { screen })} />
      {reportOpen && profile ? (
        <ReportMemberDialog target={{ id, name: profile.name || 'Member' }} onClose={() => setReportOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', paddingTop: 8, gap: 9 },
  hero: { overflow: 'hidden', borderRadius: 22, backgroundColor: colors.elev },
  photoBox: { flex: 1, overflow: 'hidden', backgroundColor: colors.elev },
  fade: { position: 'absolute', bottom: 0, width: '100%', height: '68%' },
  heroTop: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  circle: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(22,10,18,0.72)', alignItems: 'center', justifyContent: 'center' },
  counter: { color: colors.white, backgroundColor: 'rgba(22,10,18,0.72)', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5, fontSize: 12, fontWeight: '700' },
  arrows: { position: 'absolute', top: '38%', left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  heroCopy: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nameSpacer: { flex: 1 },
  name: { flexShrink: 1, color: colors.white, fontSize: 27, fontWeight: '600' },
  heroText: { color: '#f0dce8', fontSize: 13, lineHeight: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, backgroundColor: '#342131', paddingHorizontal: 7, paddingVertical: 4 },
  badgeText: { color: colors.heading, fontSize: 11, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 6 },
  action: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    padding: 6,
    backgroundColor: colors.elev,
    borderColor: 'rgba(255, 255, 255, 0.65)',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.32,
    shadowRadius: 4,
    elevation: 3,
  },
  chatAction: { backgroundColor: '#a92159' },
  actionLabel: { color: colors.white, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  dim: { opacity: 0.42 },
  pressed: { opacity: 0.72 },
  rating: { minHeight: 35, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: colors.elev },
  stars: { flexDirection: 'row', gap: 2 },
  ratingText: { color: colors.softText, fontSize: 12, fontWeight: '600' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  activeTab: { borderBottomColor: colors.accentBright },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  activeTabText: { color: colors.accentBright },
  panel: { gap: 6, paddingVertical: 4 },
  bio: { color: colors.heading, fontSize: 15, lineHeight: 22, paddingVertical: 5 },
  note: { color: colors.softText, fontSize: 13, lineHeight: 19 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 9, borderRadius: 10, backgroundColor: colors.elev },
  factLabel: { flex: 1, color: colors.softText, fontSize: 12, lineHeight: 18 },
  factValue: { flex: 2, color: colors.heading, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  thumbnails: { gap: 6 },
  thumbnail: { width: 76, height: 94, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  selectedThumbnail: { borderColor: colors.accentBright },
  report: { minHeight: 44, alignSelf: 'flex-start', alignItems: 'center', gap: 7, flexDirection: 'row' },
  link: { color: colors.accentBright, fontSize: 13, fontWeight: '700' },
  error: { paddingHorizontal: 6, gap: spacing.xs },
  heroSkeleton: { position: 'absolute', bottom: 14, left: 14, right: 14, gap: 10 },
  detailsSkeleton: { padding: 12, gap: 9, borderRadius: 12, backgroundColor: colors.elev },
  skeletonTitle: { width: '48%', height: 18, borderRadius: 8, backgroundColor: colors.border },
  skeletonLine: { width: '32%', height: 10, borderRadius: 5, backgroundColor: colors.border },
});
