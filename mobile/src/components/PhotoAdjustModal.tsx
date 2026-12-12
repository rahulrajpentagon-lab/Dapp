import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { colors, spacing } from '../theme/styles';

type Props = {
  src: string;
  title?: string;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
};

const OUT_W = 540;
const OUT_H = 675;
const ASPECT = OUT_W / OUT_H;

type Size = { w: number; h: number };

async function ensureLocalImage(src: string): Promise<string> {
  // On web the picker returns a browser-readable URL, and Expo's native cache is unavailable.
  if (Platform.OS === 'web') return src;

  if (src.startsWith('file:') || src.startsWith('content:') || src.startsWith('ph://')) {
    return src;
  }

  const cache = FileSystem.cacheDirectory;
  if (!cache) throw new Error('No cache directory');

  if (src.startsWith('data:')) {
    const match = src.match(/^data:([^;]+);base64,(.+)$/s);
    if (!match) throw new Error('Invalid data URL');
    const ext = match[1].includes('png') ? 'png' : 'jpg';
    const dest = `${cache}photo-adj-${Date.now()}.${ext}`;
    await FileSystem.writeAsStringAsync(dest, match[2], {
      encoding: FileSystem.EncodingType.Base64,
    });
    return dest;
  }

  if (/^https?:\/\//i.test(src)) {
    const dest = `${cache}photo-adj-${Date.now()}.jpg`;
    const dl = await FileSystem.downloadAsync(src, dest);
    return dl.uri;
  }

  return src;
}

async function toDataUrl(uri: string, base64?: string | null): Promise<string> {
  if (base64) return `data:image/jpeg;base64,${base64}`;
  if (Platform.OS === 'web') throw new Error('The browser did not return JPEG data.');
  const b64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:image/jpeg;base64,${b64}`;
}

/**
 * Finger-first photo framer: drag to move, pinch to zoom, twist to rotate.
 * Crops to 720×900 JPEG data URL for profile upload.
 */
export function PhotoAdjustModal({
  src,
  title = 'Frame your photo',
  onCancel,
  onConfirm,
}: Props) {
  const insets = useSafeAreaInsets();
  const bottomInset = useSystemBottomInset();
  const [stage, setStage] = useState<Size>({ w: 280, h: 350 });
  const [natural, setNatural] = useState<Size | null>(null);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const rotationRef = useRef(rotation);
  const naturalRef = useRef(natural);
  const stageRef = useRef(stage);
  const startPan = useRef({ x: 0, y: 0 });
  const startZoom = useRef(1);
  const startRotation = useRef(0);

  panRef.current = pan;
  zoomRef.current = zoom;
  rotationRef.current = rotation;
  naturalRef.current = natural;
  stageRef.current = stage;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setNatural(null);
    setLocalUri(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);

    void (async () => {
      try {
        const local = await ensureLocalImage(src);
        if (cancelled) return;
        setLocalUri(local);
        Image.getSize(
          local,
          (w, h) => {
            if (cancelled) return;
            setNatural({ w: Math.max(1, w), h: Math.max(1, h) });
            setLoading(false);
          },
          () => {
            if (cancelled) return;
            setError('Could not open this photo. Please choose another image.');
            setLoading(false);
          },
        );
      } catch {
        if (!cancelled) {
          setError('Could not open this photo. Please choose another image.');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [src]);

  const rotatedSize = (rot: number, nw: number, nh: number) => {
    const r = ((Math.round(rot) % 360) + 360) % 360;
    const quarter = Math.round(r / 90) % 4;
    return quarter === 1 || quarter === 3 ? { w: nh, h: nw } : { w: nw, h: nh };
  };

  const clampPan = (x: number, y: number, z: number, rot: number, nat: Size, st: Size) => {
    const { w, h } = rotatedSize(rot, nat.w, nat.h);
    const scale = Math.max(st.w / w, st.h / h) * z;
    const dw = w * scale;
    const dh = h * scale;
    const maxX = Math.max(0, (dw - st.w) / 2);
    const maxY = Math.max(0, (dh - st.h) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width < 8 || height < 8) return;
    setStage({ w: width, h: height });
    if (natural) {
      setPan((p) => clampPan(p.x, p.y, zoom, rotation, natural, { w: width, h: height }));
    }
  };

  const composed = useMemo(() => {
    const panGesture = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .onBegin(() => {
        startPan.current = { ...panRef.current };
      })
      .onUpdate((e) => {
        const nat = naturalRef.current;
        if (!nat) return;
        setPan(
          clampPan(
            startPan.current.x + e.translationX,
            startPan.current.y + e.translationY,
            zoomRef.current,
            rotationRef.current,
            nat,
            stageRef.current,
          ),
        );
      });

    const pinchGesture = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        startZoom.current = zoomRef.current;
      })
      .onUpdate((e) => {
        const nat = naturalRef.current;
        if (!nat) return;
        const z = Math.min(3, Math.max(1, startZoom.current * e.scale));
        setZoom(z);
        setPan((p) =>
          clampPan(p.x, p.y, z, rotationRef.current, nat, stageRef.current),
        );
      });

    const rotateGesture = Gesture.Rotation()
      .runOnJS(true)
      .onBegin(() => {
        startRotation.current = rotationRef.current;
      })
      .onUpdate((e) => {
        const deg = startRotation.current + (e.rotation * 180) / Math.PI;
        setRotation(deg);
      })
      .onEnd(() => {
        // Snap to nearest 90° so crop math stays reliable.
        const snapped = Math.round(rotationRef.current / 90) * 90;
        const normalized = ((snapped % 360) + 360) % 360;
        setRotation(normalized);
        const nat = naturalRef.current;
        if (nat) {
          setPan((p) => clampPan(p.x, p.y, zoomRef.current, normalized, nat, stageRef.current));
        }
      });

    return Gesture.Simultaneous(panGesture, pinchGesture, rotateGesture);
  }, []);

  const confirm = async () => {
    if (!natural || !localUri || stage.w < 8 || stage.h < 8) {
      setError('Editor is still loading. Try again.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const rot = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
      const actions: ImageManipulator.Action[] = [];
      if (rot !== 0) actions.push({ rotate: rot });

      const rw = rot === 90 || rot === 270 ? natural.h : natural.w;
      const rh = rot === 90 || rot === 270 ? natural.w : natural.h;
      const scale = Math.max(stage.w / rw, stage.h / rh) * zoom;
      const dw = rw * scale;
      const dh = rh * scale;
      const left = (stage.w - dw) / 2 + pan.x;
      const top = (stage.h - dh) / 2 + pan.y;

      let sx = -left / scale;
      let sy = -top / scale;
      let sWidth = stage.w / scale;
      let sHeight = stage.h / scale;

      sx = Math.max(0, Math.min(rw - 1, sx));
      sy = Math.max(0, Math.min(rh - 1, sy));
      sWidth = Math.max(1, Math.min(rw - sx, sWidth));
      sHeight = Math.max(1, Math.min(rh - sy, sHeight));

      actions.push({
        crop: {
          originX: Math.round(sx),
          originY: Math.round(sy),
          width: Math.max(1, Math.round(sWidth)),
          height: Math.max(1, Math.round(sHeight)),
        },
      });
      actions.push({ resize: { width: OUT_W, height: OUT_H } });

      const result = await ImageManipulator.manipulateAsync(localUri, actions, {
        compress: 0.72,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });

      const dataUrl = await toDataUrl(result.uri, result.base64);
      if (!dataUrl.startsWith('data:image') || dataUrl.length < 500) {
        throw new Error('empty crop');
      }
      onConfirm(dataUrl);
    } catch {
      setError('Could not save this crop. Try another photo.');
      setSaving(false);
    }
  };

  const display = useMemo(() => {
    if (!natural) return null;
    const { w, h } = rotatedSize(rotation, natural.w, natural.h);
    const scale = Math.max(stage.w / Math.max(w, 1), stage.h / Math.max(h, 1)) * zoom;
    // Show the unrotated bitmap and apply rotation via transform (matches crop space at snap).
    return {
      width: natural.w * scale,
      height: natural.h * scale,
    };
  }, [natural, rotation, stage.w, stage.h, zoom]);

  const stageHeight = Math.min(460, Math.round(Math.min(stage.w || 280, 380) / ASPECT));

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <GestureHandlerRootView style={styles.flex}>
        <View
          style={[
            styles.root,
            {
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(bottomInset, 12),
            },
          ]}
        >
          <View style={styles.head}>
            <View style={styles.headCopy}>
              <Text style={styles.eyebrow}>Profile photo</Text>
              <Text style={styles.title}>{title}</Text>
            </View>
            <Pressable
              onPress={onCancel}
              disabled={saving}
              style={styles.closeBtn}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={colors.heading} />
            </Pressable>
          </View>

          <GestureDetector gesture={composed}>
            <View
              style={[styles.stage, { height: stageHeight }]}
              onLayout={onStageLayout}
            >
              {loading ? (
                <View style={styles.statusWrap}>
                  <ActivityIndicator color={colors.plumMid} />
                  <Text style={styles.status}>Preparing photo…</Text>
                </View>
              ) : null}
              {error && !loading ? (
                <Text style={[styles.status, styles.statusError]}>{error}</Text>
              ) : null}
              {display && localUri && !error ? (
                <Image
                  source={{ uri: localUri }}
                  style={{
                    position: 'absolute',
                    width: display.width,
                    height: display.height,
                    left: stage.w / 2 - display.width / 2 + pan.x,
                    top: stage.h / 2 - display.height / 2 + pan.y,
                    transform: [{ rotate: `${rotation}deg` }],
                  }}
                  resizeMode="stretch"
                />
              ) : null}
              <View style={styles.oval} pointerEvents="none" />
              <View style={styles.frameBorder} pointerEvents="none" />
            </View>
          </GestureDetector>

          <Text style={styles.guide}>
            Drag with one finger · pinch to zoom · twist with two fingers to rotate
          </Text>

          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="ghost"
              onPress={onCancel}
              disabled={saving}
              style={styles.actionBtn}
            />
            <Button
              title="Save photo"
              onPress={() => void confirm()}
              disabled={!natural || !!error || saving}
              loading={saving}
              style={styles.actionBtn}
            />
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  headCopy: { flex: 1, minWidth: 0 },
  eyebrow: {
    color: colors.plum,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.heading,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stage: {
    width: '100%',
    alignSelf: 'center',
    maxWidth: 380,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#120810',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  status: {
    color: colors.muted,
    textAlign: 'center',
    padding: 16,
  },
  statusError: {
    color: colors.danger,
    fontWeight: '700',
  },
  oval: {
    position: 'absolute',
    alignSelf: 'center',
    top: '14%',
    width: '72%',
    height: '62%',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'transparent',
  },
  frameBorder: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 22,
  },
  guide: {
    marginTop: 14,
    marginBottom: 8,
    textAlign: 'center',
    color: colors.softText,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 'auto',
    paddingTop: 14,
  },
  actionBtn: {
    flex: 1,
  },
});
