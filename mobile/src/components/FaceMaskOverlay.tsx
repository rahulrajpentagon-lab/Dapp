import React from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { MaskLayout } from '../types';

type Props = {
  style?: StyleProp<ViewStyle>;
  photoUri?: string | null;
  hideBadge?: boolean;
  /** Normalized oval (0–1). Defaults to a portrait-centered face frost. */
  layout?: MaskLayout | null;
};

/**
 * Local preview only: soft oval frost over the face.
 * Public cards already receive a server face-blurred file — do not stack this on top.
 */
export function FaceMaskOverlay({ style, photoUri, layout }: Props) {
  if (!photoUri) {
    return <View style={[styles.wrap, style]} pointerEvents="none" />;
  }

  const cx = layout?.cx ?? 0.5;
  const cy = layout?.cy ?? 0.38;
  const scale = layout?.scale ?? 1;
  const widthPct = Math.min(52, Math.max(20, 30 * scale));
  const heightPct = widthPct / 0.9;
  const leftPct = cx * 100 - widthPct / 2;
  const topPct = cy * 100 - heightPct / 2;

  return (
    <View style={[styles.wrap, style]} pointerEvents="none">
      <View
        style={[
          styles.faceOval,
          {
            left: `${leftPct}%`,
            top: `${Math.max(2, Math.min(70, topPct))}%`,
            width: `${widthPct}%`,
          },
        ]}
      >
        <Image
          source={{ uri: photoUri }}
          blurRadius={Platform.OS === 'ios' ? 16 : 19}
          style={[styles.blurImg, Platform.OS === 'web' ? styles.blurImgWeb : null]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  faceOval: {
    position: 'absolute',
    aspectRatio: 0.9,
    borderRadius: 999,
    overflow: 'hidden',
    opacity: 0.92,
    ...(Platform.OS === 'web'
      ? ({
          WebkitMaskImage:
            'radial-gradient(ellipse 50% 50% at 50% 50%, #000 0%, #000 42%, transparent 78%)',
          maskImage:
            'radial-gradient(ellipse 50% 50% at 50% 50%, #000 0%, #000 42%, transparent 78%)',
        } as object)
      : null),
  },
  blurImg: {
    width: '240%',
    height: '240%',
    position: 'absolute',
    top: '-55%',
    left: '-70%',
    resizeMode: 'cover',
  },
  blurImgWeb: {
    ...(Platform.OS === 'web'
      ? ({
          filter: 'blur(14px)',
          transform: [{ scale: 1.08 }],
        } as object)
      : {}),
  },
});
