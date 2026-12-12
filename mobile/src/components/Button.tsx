import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { colors, spacing } from '../theme/styles';

type Variant = 'coral' | 'plum' | 'ghost' | 'soft' | 'danger';

type Props = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  block?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
};

/** Matches `.btn-coral` / `.btn-plum` / `.btn-ghost` / `.btn-danger-soft` from Ixoya styles */
export function Button({
  title,
  onPress,
  variant = 'coral',
  disabled,
  loading,
  style,
  block,
  leftIcon,
  rightIcon,
}: Props) {
  const palette = {
    coral: {
      bg: colors.accentBright,
      text: '#2a0a14',
      border: 'transparent',
      shadow: true,
    },
    plum: {
      bg: '#f4e7f6',
      text: '#2a1020',
      border: 'transparent',
      shadow: true,
    },
    ghost: {
      bg: 'transparent',
      text: colors.text,
      border: colors.border,
      shadow: false,
    },
    soft: {
      bg: colors.plumSoft,
      text: colors.heading,
      border: 'transparent',
      shadow: false,
    },
    danger: {
      bg: colors.dangerSoft,
      text: colors.danger,
      border: 'transparent',
      shadow: false,
    },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: disabled || loading ? 0.55 : pressed ? 0.9 : 1,
          shadowOpacity: palette.shadow ? 0.25 : 0,
        },
        block && styles.block,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.text} />
      ) : (
        <>
          {leftIcon}
          <Text style={[styles.label, { color: palette.text }]}>{title}</Text>
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    minHeight: 48,
    shadowColor: '#c83658',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  block: {
    alignSelf: 'stretch',
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
  },
});
