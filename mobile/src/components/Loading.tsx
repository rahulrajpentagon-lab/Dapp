import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../theme/styles';

type Props = {
  label?: string;
  full?: boolean;
};

export function Loading({ label = 'Loading…', full }: Props) {
  return (
    <View style={[styles.wrap, full && styles.full]}>
      <ActivityIndicator size="large" color={colors.accent} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  full: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  label: {
    color: colors.muted,
    fontSize: 14,
  },
});
