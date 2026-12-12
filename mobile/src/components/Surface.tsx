import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius } from '../theme/styles';

type Props = {
  children: React.ReactNode;
  style?: ViewStyle;
  pad?: boolean;
  auth?: boolean;
};

export function Surface({ children, style, pad = true, auth }: Props) {
  return (
    <View style={[styles.surface, pad && styles.pad, auth && styles.auth, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 16 },
    elevation: 6,
  },
  pad: {
    padding: 18,
  },
  auth: {
    borderRadius: 24,
    padding: 28,
  },
});
