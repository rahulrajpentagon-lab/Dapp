import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/styles';

type Props = {
  visible: boolean;
  name: string;
  onClose: () => void;
  onReport: () => void;
  onRemove: () => void;
};

/** Standard bottom action sheet for report / remove. */
export function ProfileActionSheet({ visible, name, onClose, onReport, onRemove }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sheetWidth = Math.min(width - 24, 420);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss">
        <Pressable
          style={[
            styles.sheet,
            { width: sheetWidth, paddingBottom: Math.max(insets.bottom, 12) + 8 },
          ]}
          onPress={(e) => e.stopPropagation?.()}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Ionicons name="shield-checkmark" size={22} color="#ff8fab" />
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.blurb}>Choose an action for this profile</Text>
          </View>

          <View style={styles.group}>
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={onReport}
              accessibilityRole="button"
              accessibilityLabel="Report profile"
            >
              <View style={[styles.rowIcon, styles.rowIconDanger]}>
                <Ionicons name="flag" size={18} color="#ff8a8a" />
              </View>
              <View style={styles.rowCopy}>
                <Text style={[styles.rowTitle, styles.rowTitleDanger]}>Report</Text>
                <Text style={styles.rowSub}>Flag inappropriate or unsafe behaviour</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.28)" />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={onRemove}
              accessibilityRole="button"
              accessibilityLabel="Remove this profile"
            >
              <View style={styles.rowIcon}>
                <Ionicons name="eye-off" size={18} color="#ebd0db" />
              </View>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>Remove this profile</Text>
                <Text style={styles.rowSub}>Hide from your list without reporting</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.28)" />
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [styles.cancelBtn, pressed && styles.cancelPressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 10, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  sheet: {
    borderRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 14,
    backgroundColor: '#1c141c',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 205, 0.18)',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 12,
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 8,
    marginBottom: 14,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.28)',
    marginBottom: 10,
  },
  title: {
    color: colors.heading,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  blurb: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  group: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowPressed: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  rowIconDanger: {
    backgroundColor: 'rgba(255, 80, 100, 0.14)',
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    color: '#f6e8ef',
    fontSize: 15,
    fontWeight: '800',
  },
  rowTitleDanger: {
    color: '#ff8a8a',
  },
  rowSub: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginLeft: 62,
  },
  cancelBtn: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  cancelPressed: {
    opacity: 0.85,
  },
  cancelText: {
    color: '#f6e8ef',
    fontSize: 15,
    fontWeight: '800',
  },
});
