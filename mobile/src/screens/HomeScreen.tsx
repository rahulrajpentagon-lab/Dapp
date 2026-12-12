import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { fetchDashboard } from '../api/dashboard';
import { likeProfile, passProfile } from '../api/discover';
import { AppTopBar } from '../components/AppTopBar';
import { EmptyState } from '../components/EmptyState';
import { ReportMemberDialog, type ReportTarget } from '../components/ReportMemberDialog';
import { Loading } from '../components/Loading';
import { ProfileActionSheet } from '../components/ProfileActionSheet';
import { ProfileCard } from '../components/ProfileCard';
import { useAuth } from '../context/AuthContext';
import type { DashboardData, ProfileCard as Profile } from '../types';
import { manCanAccess, type TalkAction } from '../utils/talkAccess';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import { colors, shared } from '../theme/styles';

type StatTone = 'likes' | 'matches' | 'calls' | 'chats';

const STAT_TONES: Record<
  StatTone,
  { iconBg: string; iconColor: string; cardBg: string; border: string }
> = {
  likes: {
    iconBg: 'rgba(255, 107, 134, 0.18)',
    iconColor: '#ff8da3',
    cardBg: 'rgba(74, 36, 50, 0.55)',
    border: 'rgba(255, 107, 134, 0.22)',
  },
  matches: {
    iconBg: 'rgba(240, 180, 41, 0.16)',
    iconColor: '#ffd27a',
    cardBg: 'rgba(58, 42, 20, 0.5)',
    border: 'rgba(240, 180, 41, 0.22)',
  },
  calls: {
    iconBg: 'rgba(125, 222, 176, 0.16)',
    iconColor: '#7ddeb0',
    cardBg: 'rgba(22, 53, 40, 0.5)',
    border: 'rgba(125, 222, 176, 0.22)',
  },
  chats: {
    iconBg: 'rgba(192, 139, 255, 0.16)',
    iconColor: '#c08bff',
    cardBg: 'rgba(42, 28, 58, 0.5)',
    border: 'rgba(192, 139, 255, 0.22)',
  },
};

export function HomeScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const tabClearance = useTabBarClearance();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuProfile, setMenuProfile] = useState<Profile | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchDashboard());
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load dashboard.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openTalk = (action: TalkAction, profile: Profile) => {
    if (action !== 'chat' && user?.gender === 'Man' && !manCanAccess(user, action)) {
      navigation.navigate('TalkPay', {
        action,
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
    navigation.push('Call', {
      kind: action === 'call' ? 'audio' : 'video',
      profileId: profile.id,
      profileName: profile.name,
    });
  };

  if (loading && !data) {
    return (
      <View style={shared.screen}>
        <AppTopBar />
        <Loading full />
      </View>
    );
  }

  const stats = data?.stats;

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <ScrollView
        contentContainerStyle={[styles.pad, { paddingBottom: tabClearance }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.accent}
          />
        }
      >
        {error ? <Text style={shared.fieldError}>{error}</Text> : null}

        <View style={styles.statGrid}>
          <Stat
            tone="likes"
            icon="heart"
            label="Likes"
            value={stats?.likes ?? 0}
            onPress={() => navigation.navigate('Alerts')}
          />
          <Stat
            tone="matches"
            icon="sparkles"
            label="Premium"
            value={stats?.matches ?? 0}
            onPress={() =>
              navigation.navigate('Discover', { focusPremium: true })
            }
          />
          <Stat
            tone="calls"
            icon="call"
            label="Calls"
            value={stats?.calls ?? 0}
            onPress={() => navigation.navigate('Chats')}
          />
          <Stat
            tone="chats"
            icon="chatbubbles"
            label="Chats"
            value={stats?.chats ?? 0}
            onPress={() => navigation.navigate('Chats')}
          />
        </View>

        <View style={styles.sectionHead}>
          <View style={styles.sectionCopy}>
            <Text style={styles.h2}>People you may like</Text>
            <Text style={styles.sectionSub}>Recommended for you</Text>
          </View>
          <Pressable onPress={() => navigation.navigate('Discover')} hitSlop={8}>
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        </View>

        {data?.recommended?.length ? (
          <View style={styles.list}>
            {data.recommended.map((p) => (
              <ProfileCard
                key={p.id}
                profile={p}
                onPress={() => navigation.navigate('ProfileDetail', { id: p.id })}
                onLike={() => void likeProfile(p.id).catch(reportAppFailure)}
                onDislike={() => {
                  setData((prev) => {
                    if (!prev?.recommended?.length) return prev;
                    const list = prev.recommended;
                    const i = list.findIndex((x) => x.id === p.id);
                    if (i < 0) return prev;
                    const next = [...list];
                    const [card] = next.splice(i, 1);
                    return { ...prev, recommended: [...next, card] };
                  });
                }}
                onReport={() => setMenuProfile(p)}
                onChat={() => void openTalk('chat', p)}
                onCall={() => void openTalk('call', p)}
                onVideo={() => void openTalk('video', p)}
              />
            ))}
          </View>
        ) : (
          <EmptyState
            title="No recommendations yet"
            message="Explore Discover to find people near you."
          />
        )}
      </ScrollView>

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
          setData((prev) =>
            prev
              ? { ...prev, recommended: (prev.recommended || []).filter((x) => x.id !== id) }
              : prev,
          );
          void passProfile(id).catch(reportAppFailure);
        }}
      />
      {reportTarget ? (
        <ReportMemberDialog target={reportTarget} onClose={() => setReportTarget(null)}
          onReported={() => void load()} />
      ) : null}
    </View>
  );
}

function Stat({
  tone,
  icon,
  label,
  value,
  onPress,
}: {
  tone: StatTone;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number;
  onPress?: () => void;
}) {
  const t = STAT_TONES[tone];
  const countLabel = value > 99 ? '99+' : String(value);
  return (
    <Pressable
      style={[styles.stat, { backgroundColor: t.cardBg, borderColor: t.border }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      <View style={styles.statIconWrap}>
        <View style={[styles.statIcon, { backgroundColor: t.iconBg }]}>
          <Ionicons name={icon} size={16} color={t.iconColor} />
        </View>
        <View style={[styles.countBadge, value > 0 ? styles.countBadgeOn : styles.countBadgeOff]}>
          <Text style={[styles.countText, value > 0 ? styles.countTextOn : styles.countTextOff]}>
            {countLabel}
          </Text>
        </View>
      </View>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pad: {
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  statGrid: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    marginBottom: 22,
  },
  stat: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 6,
    gap: 8,
  },
  statIconWrap: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.bg,
  },
  countBadgeOn: {
    backgroundColor: colors.accent,
  },
  countBadgeOff: {
    backgroundColor: colors.soft,
  },
  countText: {
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  countTextOn: {
    color: colors.white,
  },
  countTextOff: {
    color: colors.muted,
  },
  statLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  h2: {
    color: colors.heading,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  seeAll: {
    color: colors.plumMid,
    fontWeight: '700',
    fontSize: 13,
    marginTop: 2,
  },
  sectionSub: {
    color: colors.muted,
    fontSize: 13,
  },
  list: {
    gap: 12,
  },
});
