import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button } from './Button';
import { colors, radius, spacing } from '../theme/styles';

export type LocationChoice = 'approx' | 'device';

type Props = {
  visible: boolean;
  busy?: boolean;
  /** Suggested city label for the default (IP) option, e.g. "Bengaluru". */
  suggestedCity?: string | null;
  onConfirm: (choice: LocationChoice) => void;
  onClose: () => void;
};

/** One compact sheet: default = approximate city (no OS dialog). Device location is optional. */
export function LocationPermissionSheet({
  visible,
  busy,
  suggestedCity,
  onConfirm,
  onClose,
}: Props) {
  const [choice, setChoice] = useState<LocationChoice>('approx');

  useEffect(() => {
    if (visible) setChoice('approx');
  }, [visible]);

  const approxLabel = suggestedCity?.trim()
    ? `Use ${suggestedCity.trim()} (approximate)`
    : 'Use approximate city';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose} accessibilityRole="button">
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <Text style={styles.title}>Choose your city</Text>
          <Text style={styles.copy}>
            Nearby works with an approximate city. Device location is optional — no street address
            is stored.
          </Text>

          <Pressable
            style={[styles.option, choice === 'approx' && styles.optionOn]}
            onPress={() => setChoice('approx')}
            disabled={!!busy}
            accessibilityRole="radio"
            accessibilityState={{ selected: choice === 'approx' }}
          >
            <View style={[styles.radio, choice === 'approx' && styles.radioOn]} />
            <View style={styles.optionCopy}>
              <Text style={styles.optionTitle}>{approxLabel}</Text>
              <Text style={styles.optionHint}>Recommended · one tap · no permission popup</Text>
            </View>
            <Ionicons name="navigate-outline" size={18} color={colors.accentBright} />
          </Pressable>

          <Pressable
            style={[styles.option, choice === 'device' && styles.optionOn]}
            onPress={() => setChoice('device')}
            disabled={!!busy}
            accessibilityRole="radio"
            accessibilityState={{ selected: choice === 'device' }}
          >
            <View style={[styles.radio, choice === 'device' && styles.radioOn]} />
            <View style={styles.optionCopy}>
              <Text style={styles.optionTitle}>Use device location</Text>
              <Text style={styles.optionHint}>Asks once for approximate location</Text>
            </View>
            <Ionicons name="locate-outline" size={18} color={colors.muted} />
          </Pressable>

          <Button
            title={busy ? 'Working…' : 'Continue'}
            onPress={() => onConfirm(choice)}
            loading={!!busy}
            disabled={!!busy}
            block
          />
          <Pressable
            style={styles.skip}
            onPress={onClose}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.skipText}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(8,4,10,0.55)',
  },
  sheet: {
    backgroundColor: '#1a1016',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 4,
  },
  title: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
  copy: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 6,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  optionOn: {
    borderColor: 'rgba(255,141,163,0.45)',
    backgroundColor: 'rgba(255,75,145,0.12)',
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  radioOn: {
    borderColor: colors.accentBright,
    backgroundColor: colors.accentBright,
  },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  optionTitle: { color: colors.heading, fontSize: 15, fontWeight: '700' },
  optionHint: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  skip: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 15,
  },
});
