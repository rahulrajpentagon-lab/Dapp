import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStats } from '../context/AppStatsContext';
import type { AppStackParamList } from '../navigation/types';
import { colors, radius } from '../theme/styles';

type NavRef = NavigationContainerRefWithCurrent<AppStackParamList>;

type Props = {
  navigationRef: NavRef;
};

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

/** Floating toast for new chat (and other non-call) alerts. */
export function ChatToastHost({ navigationRef }: Props) {
  const insets = useSafeAreaInsets();
  const { toast, dismissToast, refreshStats } = useAppStats();

  if (!toast) return null;

  const open = () => {
    const note = toast;
    dismissToast();
    try {
      if (!navigationRef?.isReady?.()) return;

      const call = parseCall(note.href);
      if (call && (note.type === 'call' || note.type === 'video_call')) {
        navigationRef.navigate('Call', {
          kind: call.kind,
          profileId: call.profileId,
          callId: call.callId,
        });
        return;
      }

      if (note.type === 'wallet_recharge') {
        navigationRef.navigate('TalkPay', { action: 'chat' });
        return;
      }
      const support = note.href?.match(/\/support\/chat\/(\d+)/);
      if (support) {
        navigationRef.navigate('SupportChat', { id: Number(support[1]) });
        return;
      }
      const chatId = parseChatId(note.href);
      if (chatId) {
        navigationRef.navigate('ChatThread', { id: chatId });
        void refreshStats();
      } else if (call?.profileId) {
        navigationRef.navigate('ChatThread', { profileId: call.profileId });
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + 10 }]}
    >
      <Pressable style={styles.card} onPress={() => void open()}>
        <View style={styles.iconWrap}>
          <Ionicons
            name={toast.type === 'message' ? 'chatbubble' : 'notifications'}
            size={18}
            color={colors.heading}
          />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title} numberOfLines={1}>
            {toast.title}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {toast.body}
          </Text>
        </View>
        <Pressable
          onPress={dismissToast}
          hitSlop={10}
          accessibilityLabel="Dismiss"
          style={styles.close}
        >
          <Ionicons name="close" size={16} color={colors.muted} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 1200,
    elevation: 1200,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.heading, fontWeight: '800', fontSize: 14 },
  body: { color: colors.softText, fontSize: 13, fontWeight: '500' },
  close: { padding: 4 },
});
