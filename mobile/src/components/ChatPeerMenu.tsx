import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, spacing } from '../theme/styles';

type Props = {
  visible: boolean;
  name: string;
  muted?: boolean;
  onClose: () => void;
  onViewProfile: () => void;
  onToggleMute: () => void;
  onReport: () => void;
  onDeleteChat: () => void;
  onBlock: () => void;
};

export function ChatPeerMenu({
  visible,
  name,
  muted,
  onClose,
  onViewProfile,
  onToggleMute,
  onReport,
  onDeleteChat,
  onBlock,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.card}>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          <MenuRow icon="person-outline" label="View Profile" onPress={onViewProfile} />
          <MenuRow
            icon={muted ? 'notifications-outline' : 'notifications-off-outline'}
            label={muted ? 'Unmute Notifications' : 'Mute Notifications'}
            onPress={onToggleMute}
          />
          <MenuRow icon="flag-outline" label="Report User" onPress={onReport} />
          <MenuRow icon="trash-outline" label="Delete Chat" danger onPress={onDeleteChat} />
          <MenuRow icon="ban-outline" label="Block User" danger onPress={onBlock} />
        </View>
      </Pressable>
    </Modal>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.heading} />
      <Text style={[styles.rowText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-start',
    paddingTop: 88,
    paddingHorizontal: spacing.lg,
  },
  card: {
    backgroundColor: colors.elev,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  title: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  rowText: { color: colors.heading, fontSize: 15, fontWeight: '600' },
  danger: { color: colors.danger },
});
