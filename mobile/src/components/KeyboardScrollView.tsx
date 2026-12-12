import React, { useCallback, useEffect, useRef } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { useAndroidKeyboardOverlap } from '../hooks/useAndroidKeyboardOverlap';

export function KeyboardScrollView({
  scrollRef, contentContainerStyle, onContentSizeChange, onScroll, onFocus, onBlur, onLayout, ...props
}: ScrollViewProps & { scrollRef?: React.RefObject<ScrollViewInstance | null> }) {
  const internalScroll = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? internalScroll;
  const offset = useRef(0);
  const focusedField = useRef<ReturnType<typeof TextInput.State.currentlyFocusedInput>>(null);
  const frame = useRef<number | undefined>(undefined);
  const getViewport = useCallback(() => scroll.current?.getNativeScrollRef(), [scroll]);
  const { overlap, measure } = useAndroidKeyboardOverlap(getViewport);

  const revealField = useCallback(() => {
    if (Platform.OS === 'web') return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      const viewport = getViewport();
      const field = focusedField.current;
      const keyboard = Keyboard.metrics();
      if (!viewport || !keyboard || !field || field !== TextInput.State.currentlyFocusedInput()) return;
      viewport.measureInWindow((_x, top, _width, height) => {
        field.measureInWindow((_fieldX, fieldTop, _fieldWidth, fieldHeight) => {
          const currentKeyboard = Keyboard.metrics();
          if (!currentKeyboard || field !== focusedField.current ||
              field !== TextInput.State.currentlyFocusedInput() || fieldHeight <= 0) return;
          const visibleBottom = Math.min(top + height, currentKeyboard.screenY) - 20;
          const overflow = fieldTop + fieldHeight - visibleBottom;
          if (overflow > 0) scroll.current?.scrollTo({ y: offset.current + overflow, animated: true });
        });
      });
    });
  }, [getViewport, scroll]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', revealField);
    const moved = Platform.OS === 'ios' ? Keyboard.addListener('keyboardDidChangeFrame', revealField) : undefined;
    return () => {
      shown.remove();
      moved?.remove();
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    };
  }, [revealField]);

  useEffect(() => { revealField(); }, [overlap, revealField]);

  const padding = StyleSheet.flatten(contentContainerStyle);
  const bottomPadding = padding?.paddingBottom ?? padding?.paddingVertical ?? padding?.padding ?? 0;
  return (
    <ScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets
      scrollEventThrottle={16}
      {...props}
      contentContainerStyle={[
        contentContainerStyle,
        overlap > 0 && { paddingBottom: (typeof bottomPadding === 'number' ? bottomPadding : 0) + overlap + 20 },
      ]}
      onFocus={event => { focusedField.current = TextInput.State.currentlyFocusedInput(); onFocus?.(event); revealField(); }}
      onBlur={event => { focusedField.current = null; onBlur?.(event); }}
      onLayout={event => { onLayout?.(event); measure(); revealField(); }}
      onContentSizeChange={(width, height) => { onContentSizeChange?.(width, height); revealField(); }}
      onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; onScroll?.(event); }}
    />
  );
}
