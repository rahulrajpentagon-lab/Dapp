import React from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
  type ImageStyle,
  type ViewStyle,
} from 'react-native';

type Props = {
  size?: 'sm' | 'md' | 'lg';
  style?: ViewStyle;
  imageStyle?: ImageStyle;
  onPress?: () => void;
};

const logo = require('../../assets/ixoya-wordmark.png');

/** Logo artwork aspect (~1252x624 hi-res). */
const LOGO_ASPECT = 1252 / 624;

/** Ixoya brand mark from official logo artwork. */
export function Brand({ size = 'md', style, imageStyle, onPress }: Props) {
  const height = size === 'lg' ? 80 : size === 'sm' ? 40 : 56;
  const width = Math.round(height * LOGO_ASPECT);

  const content = (
    <Image
      source={logo}
      style={[{ height, width }, styles.logo, imageStyle]}
      resizeMode="contain"
      // High-res asset (4x) — keep full fidelity on retina screens.
      resizeMethod="resize"
      accessibilityLabel="Ixoya"
    />
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.wrap, style, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Ixoya home"
        hitSlop={8}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={[styles.wrap, style]}>{content}</View>;
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  logo: {
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.9,
  },
});
