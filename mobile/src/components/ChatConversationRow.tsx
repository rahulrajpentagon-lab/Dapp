import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ConversationSummary } from '../types';
import { profileImageSource } from '../utils/profilePhotos';
import { colors, spacing } from '../theme/styles';

type Props = {
  item: ConversationSummary;
  onPress: () => void;
};

function previewMeta(item: ConversationSummary): {
  text: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  iconColor?: string;
} {
  const last = item.lastMessage;
  if (!last) return { text: 'Say hello' };

  if (last.type === 'image') {
    return {
      text: last.from === 'them' ? 'sent a photo' : 'Photo',
      icon: 'image',
      iconColor: colors.accentBright,
    };
  }

  if (last.type === 'voice') {
    return {
      text: last.from === 'them' ? 'Voice message' : 'Voice message',
      icon: 'mic',
      iconColor: colors.softText,
    };
  }

  if (last.type === 'call') {
    return {
      text: last.text || 'Call',
      icon: /video/i.test(last.text || '') ? 'videocam' : 'call',
      iconColor: colors.softText,
    };
  }

  return { text: last.text || 'Say hello' };
}

export function ChatConversationRow({ item, onPress }: Props) {
  const photo = item.profile?.photos?.[0];
  const name = item.profile?.name || 'Member';
  const unread = item.unread > 0;
  const online = !!item.profile?.online;
  const verified = !!item.profile?.verified;
  const preview = previewMeta(item);
  const fromMe = item.lastMessage?.from === 'me';

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        unread ? styles.cardUnread : styles.cardRead,
        pressed && styles.cardPressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open chat with ${name}${unread ? `, ${item.unread} unread` : ''}`}
    >
      <View style={styles.avatarWrap}>
        <Image
          source={profileImageSource(photo, item.profile?.gender)}
          style={styles.avatar}
        />
        {online ? <View style={styles.onlineDot} /> : null}
      </View>

      <View style={styles.copy}>
        <View style={styles.topLine}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
              {name}
            </Text>
            {verified ? (
              <Ionicons name="checkmark-circle" size={14} color="#4da3ff" />
            ) : null}
          </View>
          {item.lastMessage?.time ? (
            <Text style={[styles.time, unread && styles.timeUnread]}>{item.lastMessage.time}</Text>
          ) : null}
        </View>

        <View style={styles.previewRow}>
          {fromMe && !unread ? (
            <Ionicons name="checkmark-done" size={14} color="#34B7F1" style={styles.ticks} />
          ) : null}
          {preview.icon ? (
            <Ionicons
              name={preview.icon}
              size={13}
              color={preview.iconColor || colors.softText}
              style={styles.previewIcon}
            />
          ) : null}
          <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
            {preview.text}
          </Text>
        </View>
      </View>

      {unread ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{item.unread > 99 ? '99+' : item.unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(36, 21, 31, 0.92)',
  },
  cardUnread: {
    borderWidth: 1.5,
    borderColor: 'rgba(255, 109, 134, 0.95)',
    shadowColor: '#ff6b86',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  cardRead: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  cardPressed: {
    opacity: 0.92,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.plumSoft,
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22c55e',
    borderWidth: 2,
    borderColor: '#24151f',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  nameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  name: {
    color: colors.heading,
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  nameUnread: {
    fontWeight: '600',
  },
  time: {
    color: colors.softText,
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 0,
  },
  timeUnread: {
    color: 'rgba(255, 192, 204, 0.85)',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  ticks: {
    marginRight: 4,
  },
  previewIcon: {
    marginRight: 5,
  },
  preview: {
    flex: 1,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '400',
  },
  previewUnread: {
    color: 'rgba(255, 224, 232, 0.9)',
    fontWeight: '500',
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.accentBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
});
