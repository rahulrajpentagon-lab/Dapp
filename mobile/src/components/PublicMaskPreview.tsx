import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { colors, radius } from '../theme/styles';
import type { MaskLayout } from '../types';

type Props = {
  photoUri: string;
  maskOn: boolean;
  layout: MaskLayout;
  onMaskOnChange: (on: boolean) => void;
  onLayoutChange: (layout: MaskLayout) => void;
  /** Hide Clear/Masked toggle when adjusting extra photos. */
  showModeToggle?: boolean;
  title?: string;
  kicker?: string;
  /** Smaller card for side-by-side photo rows. */
  compact?: boolean;
  /** Show only Clear/Masked controls (no image stage). */
  toggleOnly?: boolean;
  style?: object;
};

const DEFAULT_LAYOUT: MaskLayout = { cx: 0.5, cy: 0.38, scale: 1 };

/** Attractive public-only preview with Clear / Face masked + draggable face frost. */
export function PublicMaskPreview({
  photoUri,
  maskOn,
  layout,
  onMaskOnChange,
  onLayoutChange,
  showModeToggle = true,
  title = 'Public photo',
  kicker = 'How others see you',
  compact = false,
  toggleOnly = false,
  style,
}: Props) {
  const [box, setBox] = useState({ w: 320, h: 400 });
  const layoutRef = useRef(layout);
  const startRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    if (!maskOn) return;
    // Soft auto-place when first enabling mask with default layout.
    if (
      Math.abs(layout.cx - DEFAULT_LAYOUT.cx) < 0.001 &&
      Math.abs(layout.cy - DEFAULT_LAYOUT.cy) < 0.001 &&
      Math.abs(layout.scale - 1) < 0.001
    ) {
      void autoPlaceFace(photoUri).then((next) => {
        if (next) onLayoutChange(next);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maskOn, photoUri]);

  const onPreviewLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 8 && height > 8) setBox({ w: width, h: height });
  };

  const oval = useMemo(() => {
    // Smaller, lighter frost — covers features without a heavy veil.
    const baseW = box.w * 0.3;
    const baseH = baseW / 0.9;
    const w = baseW * layout.scale;
    const h = baseH * layout.scale;
    return {
      width: w,
      height: h,
      left: layout.cx * box.w - w / 2,
      top: layout.cy * box.h - h / 2,
    };
  }, [box.w, box.h, layout.cx, layout.cy, layout.scale]);

  const composed = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .onBegin(() => {
        startRef.current = { ...layoutRef.current };
      })
      .onUpdate((e) => {
        const next: MaskLayout = {
          ...startRef.current,
          cx: clamp01(startRef.current.cx + e.translationX / Math.max(1, box.w)),
          cy: clamp01(startRef.current.cy + e.translationY / Math.max(1, box.h)),
        };
        onLayoutChange(next);
      });

    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        startRef.current = { ...layoutRef.current };
      })
      .onUpdate((e) => {
        onLayoutChange({
          ...startRef.current,
          scale: Math.min(1.7, Math.max(0.65, startRef.current.scale * e.scale)),
        });
      });

    return Gesture.Simultaneous(pan, pinch);
  }, [box.w, box.h, onLayoutChange]);

  return (
    <View style={[styles.root, compact && styles.rootCompact, style]}>
      <View style={styles.headRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.kicker, compact && styles.kickerCompact]}>{kicker}</Text>
          <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {maskOn && !toggleOnly ? (
          <Pressable
            onPress={() => onLayoutChange({ ...DEFAULT_LAYOUT })}
            style={[styles.resetBtn, compact && styles.resetBtnCompact]}
            accessibilityLabel="Reset mask position"
          >
            <Ionicons name="refresh" size={compact ? 14 : 16} color={colors.plumMid} />
            {!compact ? <Text style={styles.resetText}>Reset</Text> : null}
          </Pressable>
        ) : null}
      </View>

      {showModeToggle ? (
        <View style={styles.toggleTrack}>
          <Pressable
            onPress={() => onMaskOnChange(false)}
            style={[styles.toggleItem, !maskOn && styles.toggleItemOn]}
          >
            <Ionicons
              name="happy-outline"
              size={18}
              color={!maskOn ? colors.heading : colors.muted}
            />
            <Text style={[styles.toggleLabel, !maskOn && styles.toggleLabelOn]}>Clear</Text>
            <Text style={[styles.toggleHint, !maskOn && styles.toggleHintOn]}>
              Full face visible
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onMaskOnChange(true)}
            style={[styles.toggleItem, maskOn && styles.toggleItemOnMask]}
          >
            <Ionicons
              name="eye-off-outline"
              size={18}
              color={maskOn ? colors.heading : colors.muted}
            />
            <Text style={[styles.toggleLabel, maskOn && styles.toggleLabelOn]}>Masked</Text>
            <Text style={[styles.toggleHint, maskOn && styles.toggleHintOn]}>
              Face softly blurred
            </Text>
          </Pressable>
        </View>
      ) : null}

      {!toggleOnly ? (
        <View
          style={[styles.previewShell, compact && styles.previewShellCompact]}
          onLayout={onPreviewLayout}
        >
          <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />
          {maskOn ? (
            <GestureDetector gesture={composed}>
              <View style={StyleSheet.absoluteFill} collapsable={false}>
                <View
                  style={[
                    styles.oval,
                    {
                      width: oval.width,
                      height: oval.height,
                      left: oval.left,
                      top: oval.top,
                    },
                  ]}
                >
                  <Image
                    source={{ uri: photoUri }}
                    blurRadius={Platform.OS === 'ios' ? 23 : 28}
                    style={[
                      styles.blurFill,
                      {
                        width: box.w,
                        height: box.h,
                        left: -oval.left,
                        top: -oval.top,
                      },
                      Platform.OS === 'web' ? styles.blurWeb : null,
                    ]}
                  />
                  <View style={styles.dragHint}>
                    <Ionicons name="move" size={14} color="#fff" />
                  </View>
                </View>
              </View>
            </GestureDetector>
          ) : (
            <View style={styles.clearBadge}>
              <Ionicons name="checkmark-circle" size={14} color={colors.success} />
              <Text style={styles.clearBadgeText}>Unmasked</Text>
            </View>
          )}
        </View>
      ) : null}

      {!toggleOnly && !compact ? (
        <Text style={styles.help}>
          {maskOn
            ? 'Drag the soft oval over your face · pinch to resize. Only this public view is shown to others.'
            : 'Your clear photo is shown publicly. Switch to Masked to hide your face with a soft blur.'}
        </Text>
      ) : null}
      {!toggleOnly && compact && maskOn ? (
        <Text style={styles.helpCompact}>Drag · pinch</Text>
      ) : null}
    </View>
  );
}

function clamp01(n: number) {
  return Math.min(0.92, Math.max(0.08, n));
}

/** Best-effort face place: web uses face-api when available; otherwise portrait prior. */
async function autoPlaceFace(uri: string): Promise<MaskLayout | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return { ...DEFAULT_LAYOUT };
  }
  try {
    const { warmFaceModels } = await import('../utils/detectGender');
    await warmFaceModels();
    const faceapi = (window as any).faceapi;
    if (!faceapi) return { ...DEFAULT_LAYOUT };

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('img'));
      el.src = uri;
    });

    const det =
      (await faceapi
        .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 }))
        .withFaceLandmarks?.()) ||
      (await faceapi.detectSingleFace(
        img,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 }),
      ));

    if (!det?.box) return { ...DEFAULT_LAYOUT };
    const box = det.box;
    const cx = (box.x + box.width / 2) / img.width;
    const cy = (box.y + box.height * 0.46) / img.height;
    const faceRatio = box.width / img.width;
    const scale = Math.min(1.55, Math.max(0.75, faceRatio / 0.42));
    return {
      cx: clamp01(cx),
      cy: clamp01(cy),
      scale,
    };
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}

export const defaultMaskLayout = DEFAULT_LAYOUT;

const styles = StyleSheet.create({
  root: { gap: 12 },
  rootCompact: { flex: 1, minWidth: 0, gap: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kicker: {
    color: colors.plum,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  kickerCompact: { fontSize: 9, letterSpacing: 0.8 },
  title: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginTop: 2,
  },
  titleCompact: { fontSize: 14 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resetBtnCompact: { paddingHorizontal: 8, paddingVertical: 6 },
  resetText: { color: colors.plumMid, fontWeight: '700', fontSize: 12 },
  toggleTrack: {
    flexDirection: 'row',
    gap: 8,
    padding: 4,
    borderRadius: 18,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleItem: {
    flex: 1,
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    alignItems: 'center',
  },
  toggleItemOn: {
    backgroundColor: colors.plumSoft,
    borderWidth: 1,
    borderColor: 'rgba(240,182,212,0.35)',
  },
  toggleItemOnMask: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(255,109,134,0.4)',
  },
  toggleLabel: {
    color: colors.muted,
    fontWeight: '800',
    fontSize: 14,
    marginTop: 4,
  },
  toggleLabelOn: { color: colors.heading },
  toggleHint: {
    color: colors.softText,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  toggleHintOn: { color: colors.accentText },
  previewShell: {
    width: '100%',
    aspectRatio: 0.8,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#120810',
    borderWidth: 1,
    borderColor: colors.border,
  },
  previewShellCompact: {
    borderRadius: 16,
    aspectRatio: 0.78,
  },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  oval: {
    position: 'absolute',
    borderRadius: 999,
    overflow: 'hidden',
  },
  blurFill: {
    position: 'absolute',
    resizeMode: 'cover',
  },
  blurWeb: {
    ...(Platform.OS === 'web'
      ? ({
          filter: 'blur(21px)',
        } as object)
      : null),
  },
  dragHint: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(20,9,16,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  clearBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20,9,16,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(125,222,176,0.35)',
  },
  clearBadgeText: { color: colors.success, fontWeight: '700', fontSize: 12 },
  help: {
    color: colors.softText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  helpCompact: {
    color: colors.softText,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
});
