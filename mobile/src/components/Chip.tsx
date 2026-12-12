import React from 'react';
import { Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../theme/styles';

type Props = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  muted?: boolean;
  discover?: boolean;
  style?: ViewStyle;
};

export function Chip({ label, selected, onPress, muted, discover, style }: Props) {
  if (discover && selected) {
    return (
      <Pressable onPress={onPress} style={style} accessibilityRole="button" accessibilityState={{ selected: true }}>
        <LinearGradient
          colors={['#ff4b91', '#df2369']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.discover, styles.discoverActive]}
        >
          <Text style={styles.discoverActiveText}>{label}</Text>
        </LinearGradient>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected: Boolean(selected) } : undefined}
      style={[
        discover ? styles.discover : styles.chip,
        selected && !discover && styles.selected,
        muted && styles.muted,
        style,
      ]}
    >
      <Text
        style={[
          discover ? styles.discoverText : styles.text,
          selected && !discover && styles.selectedText,
          muted && styles.mutedText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: {
    backgroundColor: colors.accentBright,
    borderColor: 'transparent',
  },
  text: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  selectedText: {
    color: '#2a0a14',
  },
  muted: {
    minHeight: 28,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  mutedText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.softText,
  },
  discover: {
    flexGrow: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.elev,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discoverActive: {
    borderWidth: 0,
    shadowColor: '#df2369',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  discoverText: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 12.5,
  },
  discoverActiveText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 12.5,
  },
});
