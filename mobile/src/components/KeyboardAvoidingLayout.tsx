import React, { useCallback, useRef, type ComponentProps } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAndroidKeyboardOverlap } from '../hooks/useAndroidKeyboardOverlap';

type Props = Pick<ComponentProps<typeof KeyboardAvoidingView>, 'children' | 'style' | 'keyboardVerticalOffset'> & {
  contentStyle?: StyleProp<ViewStyle>;
};

export function KeyboardAvoidingLayout({ children, style, contentStyle, keyboardVerticalOffset }: Props) {
  const viewport = useRef<React.ComponentRef<typeof View>>(null);
  const getViewport = useCallback(() => viewport.current, []);
  const { overlap, measure } = useAndroidKeyboardOverlap(getViewport);

  return (
    <KeyboardAvoidingView
      style={style}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <View ref={viewport} collapsable={false} onLayout={measure} style={styles.viewport}>
        <View style={[styles.viewport, overlap > 0 && { paddingBottom: overlap }]}>
          {contentStyle ? <View style={[styles.viewport, contentStyle]}>{children}</View> : children}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
});
