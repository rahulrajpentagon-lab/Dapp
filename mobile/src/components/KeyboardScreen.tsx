import React, { type ReactNode } from 'react';
import {
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { KeyboardScrollView } from './KeyboardScrollView';

type Props = {
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
};

/**
 * Form/OTP screens: keep focused fields above the soft keyboard on iOS + Android.
 */
export function KeyboardScreen({
  children,
  contentContainerStyle,
  style,
}: Props) {
  const insets = useSafeAreaInsets();
  const bottomInset = useSystemBottomInset();
  return (
    <KeyboardScrollView
      style={[styles.flex, style]}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingBottom: Math.max(bottomInset, 16) + 80,
            paddingTop: Math.max(insets.top, 8),
          },
          contentContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {children}
    </KeyboardScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
});
