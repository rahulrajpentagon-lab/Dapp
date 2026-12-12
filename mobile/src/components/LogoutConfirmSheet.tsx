import React from 'react';
import {
  ActivityIndicator,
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
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/** Professional logout confirmation — matches profile action sheet language. */
export function LogoutConfirmSheet({ visible, busy = false, onClose, onConfirm }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sheetWidth = Math.min(width - 24, 420);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={busy ? undefined : onClose}
        accessibilityLabel="Dismiss"
      >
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
              <Ionicons name="log-out-outline" size={22} color="#ff8fab" />
            </View>
            <Text style={styles.title}>Sign out</Text>
            <Text style={styles.blurb}>
              End your session on this device. You can sign back in anytime with email OTP.
            </Text>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.confirmBtn,
              pressed && !busy && styles.confirmPressed,
              busy && styles.confirmBusy,
            ]}
            onPress={onConfirm}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Confirm log out"
          >
            {busy ? (
              <ActivityIndicator color="#2a0a14" />
            ) : (
              <>
                <Ionicons name="log-out-outline" size={18} color="#2a0a14" />
                <Text style={styles.confirmText}>Log out</Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.cancelBtn, pressed && !busy && styles.cancelPressed]}
            onPress={onClose}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.cancelText}>Stay signed in</Text>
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
    marginBottom: 16,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.28)',
    marginBottom: 12,
  },
  title: {
    color: colors.heading,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  blurb: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 300,
  },
  confirmBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#ff8fab',
    marginBottom: 8,
  },
  confirmPressed: {
    opacity: 0.9,
  },
  confirmBusy: {
    opacity: 0.75,
  },
  confirmText: {
    color: '#2a0a14',
    fontSize: 15.5,
    fontWeight: '800',
  },
  cancelBtn: {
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
