import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications';
import { updateProfileSettings } from '../api/profile';
import { AppTopBar } from '../components/AppTopBar';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { useAppStats } from '../context/AppStatsContext';
import { useAuth } from '../context/AuthContext';
import type { AppStackParamList } from '../navigation/types';
import type { AppNotification } from '../types';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import { colors, shared, spacing } from '../theme/styles';

const CHAT_TYPES = new Set(['message', 'call', 'video_call']);

function parseChatId(href: string | null | undefined): number | null {
  const m = href?.match(/\/app\/chats\/(\d+)/);
  if (!m) return null;
  const id = Number(m[1]);
  return id > 0 ? id : null;
}

function parseCall(href: string | null | undefined): {
  profileId: number;
  kind: 'audio' | 'video';
  callId?: number;
} | null {
  const m = href?.match(/\/app\/call\/(\d+)/);
  if (!m) return null;
  const profileId = Number(m[1]);
  if (profileId < 1) return null;
  const kind = /[?&]kind=video/.test(href || '') ? 'video' : 'audio';
  const session = href?.match(/[?&]session=(\d+)/);
  const callId = session ? Number(session[1]) : undefined;
  return { profileId, kind, callId: callId && callId > 0 ? callId : undefined };
}

function typeMeta(type: string): {
  icon: keyof typeof Ionicons.glyphMap;
  tone: 'message' | 'call' | 'video' | 'like' | 'default';
  label: string;
} {
  switch (type) {
    case 'like':
      return { icon: 'heart', tone: 'like', label: 'Like' };
    case 'match':
      return { icon: 'heart-circle', tone: 'like', label: 'Match' };
    case 'message':
      return { icon: 'chatbubble', tone: 'message', label: 'Message' };
    case 'call':
      return { icon: 'call', tone: 'call', label: 'Voice call' };
    case 'video_call':
      return { icon: 'videocam', tone: 'video', label: 'Video call' };
    case 'verification':
      return { icon: 'shield-checkmark', tone: 'default', label: 'Verified' };
    default:
      return { icon: 'notifications', tone: 'default', label: 'Update' };
  }
}

export function NotificationsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute();
  const isStackAlerts = route.name === 'Alerts';
  const tabClearance = useTabBarClearance();
  const { refreshStats } = useAppStats();
  const { user, setUser } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [dndBusy, setDndBusy] = useState(false);
  const doNotDisturb = Boolean(
    user?.settings &&
      typeof user.settings === 'object' &&
      (user.settings as { doNotDisturb?: boolean }).doNotDisturb,
  );

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  useLayoutEffect(() => {
    if (!isStackAlerts) return;
    navigation.setOptions({
      headerTitle: doNotDisturb
        ? () => (
            <Pressable
              onPress={() => void setDoNotDisturb(false)}
              disabled={dndBusy}
              accessibilityRole="button"
              accessibilityLabel="Do Not Disturb mode. Tap to turn off."
            >
              <Text style={styles.navTitle}>Do Not Disturb mode</Text>
              <Text style={styles.navHint}>Tap to turn off</Text>
            </Pressable>
          )
        : 'Notifications',
    });
  }, [doNotDisturb, dndBusy, isStackAlerts, navigation]);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchNotifications();
      setItems(res.notifications);
      void refreshStats();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load notifications.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshStats]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const setDoNotDisturb = async (next: boolean) => {
    if (dndBusy || !user || next === doNotDisturb) return;
    setDndBusy(true);
    setError('');
    const prevSettings =
      user.settings && typeof user.settings === 'object' ? { ...user.settings } : {};
    setUser({ ...user, settings: { ...prevSettings, doNotDisturb: next } });
    try {
      const res = await updateProfileSettings({
        settings: { ...prevSettings, doNotDisturb: next },
      });
      setUser(res.user);
    } catch (e) {
      setUser({ ...user, settings: prevSettings });
      setError(appErrorMessage(e, 'Could not update Do Not Disturb.'));
    } finally {
      setDndBusy(false);
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      void refreshStats();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not mark read.'));
    }
  };

  const openAlert = (item: AppNotification) => {
    if (!item.read) {
      void markNotificationRead(item.id).then(() => {
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
        void refreshStats();
      }).catch((cause: unknown) => {
        setError(appErrorMessage(cause, 'Could not mark this notification as read.'));
      });
    }

    const call = parseCall(item.href);
    if (call && (item.type === 'call' || item.type === 'video_call')) {
      navigation.push('Call', { kind: call.kind, profileId: call.profileId, callId: call.callId });
      return;
    }
    if (item.type === 'wallet_recharge') {
      navigation.navigate('TalkPay', { action: 'chat' });
      return;
    }
    const support = item.href?.match(/\/support\/chat\/(\d+)/);
    if (support) {
      navigation.navigate('SupportChat', { id: Number(support[1]) });
      return;
    }
    const chatId = parseChatId(item.href);
    if (chatId) {
      navigation.navigate('ChatThread', { id: chatId });
    } else if (call && CHAT_TYPES.has(item.type)) {
      navigation.navigate('ChatThread', { profileId: call.profileId });
    } else if (item.type === 'like' || item.type === 'match') {
      navigation.navigate('Tabs');
    }
  };

  if (loading && !items.length) {
    return <Loading full />;
  }

  return (
    <View style={shared.screen}>
      {isStackAlerts ? null : <AppTopBar />}
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.h2}>Notifications</Text>
          {doNotDisturb ? (
            <Pressable onPress={() => void setDoNotDisturb(false)} disabled={dndBusy} hitSlop={8}>
              <Text style={styles.headerSub}>Do Not Disturb mode · tap to turn off</Text>
            </Pressable>
          ) : (
            <Text style={styles.headerSub}>
              {unreadCount > 0
                ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}`
                : items.length
                  ? 'Likes, matches, calls, and messages'
                  : 'No alerts yet'}
            </Text>
          )}
        </View>
        {unreadCount > 0 ? (
          <Pressable onPress={() => void markAll()} hitSlop={8} style={styles.readAllBtn}>
            <Text style={styles.readAllText}>Mark all read</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.muteCard}>
        <View style={styles.muteCopy}>
          <Text style={styles.muteTitle}>Mute incoming notifications</Text>
          <Text style={styles.muteSub}>
            {doNotDisturb ? 'Do Not Disturb is on' : 'Do Not Disturb is off'}
          </Text>
        </View>
        <View style={styles.switcher}>
          <Pressable
            disabled={dndBusy}
            onPress={() => void setDoNotDisturb(false)}
            style={[styles.switchBtn, !doNotDisturb && styles.switchOff]}
            accessibilityRole="button"
            accessibilityState={{ selected: !doNotDisturb }}
          >
            <Text style={[styles.switchText, !doNotDisturb && styles.switchTextOn]}>Off</Text>
          </Pressable>
          <Pressable
            disabled={dndBusy}
            onPress={() => void setDoNotDisturb(true)}
            style={[styles.switchBtn, doNotDisturb && styles.switchOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: doNotDisturb }}
          >
            <Text style={[styles.switchText, doNotDisturb && styles.switchTextOn]}>On</Text>
          </Pressable>
        </View>
      </View>
      {error ? <Text style={[shared.fieldError, styles.pad]}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: isStackAlerts ? 48 : tabClearance },
        ]}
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
        ListEmptyComponent={
          <EmptyState
            title="No alerts yet"
            message="Likes, matches, calls, and messages will appear here."
          />
        }
        renderItem={({ item }) => {
          const meta = typeMeta(item.type);
          const unread = !item.read;
          return (
            <Pressable
              onPress={() => void openAlert(item)}
              accessibilityRole="button"
              style={[styles.card, unread ? styles.cardUnread : styles.cardRead]}
            >
              {unread ? <View style={styles.unreadDot} /> : <View style={styles.readSpacer} />}
              <View style={[styles.iconWrap, styles[`tone_${meta.tone}`]]}>
                <Ionicons name={meta.icon} size={18} color="#fff" />
              </View>
              <View style={styles.copy}>
                <Text
                  style={[styles.title, unread ? styles.titleUnread : styles.titleRead]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[styles.body, unread ? styles.bodyUnread : styles.bodyRead]}
                  numberOfLines={2}
                >
                  {item.body}
                </Text>
                <View style={styles.metaRow}>
                  <Text style={[styles.badge, unread ? styles.badgeUnread : styles.badgeRead]}>
                    {meta.label}
                  </Text>
                  <Text style={[styles.time, unread ? styles.timeUnread : styles.timeRead]}>
                    {item.time}
                  </Text>
                </View>
              </View>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={unread ? colors.softText : 'rgba(255,255,255,0.28)'}
              />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: 12,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  h2: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  navTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
  },
  navHint: {
    color: '#fecaca',
    fontSize: 11,
    fontWeight: '700',
  },
  headerSub: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '500',
  },
  readAllBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
  },
  readAllText: {
    color: colors.accentText,
    fontWeight: '700',
    fontSize: 12.5,
  },
  muteCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  muteCopy: { flex: 1, minWidth: 0, gap: 2 },
  muteTitle: { color: colors.heading, fontWeight: '800', fontSize: 14 },
  muteSub: { color: colors.muted, fontSize: 12 },
  switcher: {
    flexDirection: 'row',
    borderRadius: 999,
    backgroundColor: colors.tint,
    padding: 3,
  },
  switchBtn: {
    minWidth: 52,
    minHeight: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  switchOn: { backgroundColor: '#dc2626' },
  switchOff: { backgroundColor: '#4b5563' },
  switchText: { color: colors.softText, fontWeight: '800', fontSize: 13 },
  switchTextOn: { color: '#fff' },
  pad: {
    paddingHorizontal: spacing.lg,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 8,
  },
  cardUnread: {
    borderColor: 'rgba(255,107,134,0.45)',
    backgroundColor: 'rgba(74,36,50,0.55)',
  },
  cardRead: {
    borderColor: 'rgba(255,255,255,0.06)',
    backgroundColor: 'rgba(36,21,31,0.55)',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accentBright,
  },
  readSpacer: {
    width: 8,
    height: 8,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tone_message: { backgroundColor: '#6d5cff' },
  tone_call: { backgroundColor: '#1fd98f' },
  tone_video: { backgroundColor: '#ff3d86' },
  tone_like: { backgroundColor: '#ff4b91' },
  tone_default: { backgroundColor: '#f0b429' },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontSize: 15,
    letterSpacing: -0.1,
  },
  titleUnread: {
    color: colors.heading,
    fontWeight: '800',
  },
  titleRead: {
    color: 'rgba(248,242,246,0.55)',
    fontWeight: '500',
  },
  body: {
    fontSize: 13,
    lineHeight: 18,
  },
  bodyUnread: {
    color: colors.softText,
    fontWeight: '600',
  },
  bodyRead: {
    color: 'rgba(192,174,184,0.55)',
    fontWeight: '400',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  badgeUnread: {
    color: colors.accentText,
  },
  badgeRead: {
    color: 'rgba(255,192,204,0.45)',
  },
  time: {
    fontSize: 11.5,
  },
  timeUnread: {
    color: colors.muted,
    fontWeight: '600',
  },
  timeRead: {
    color: 'rgba(213,198,208,0.4)',
    fontWeight: '400',
  },
});
