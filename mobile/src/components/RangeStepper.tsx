import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors } from '../theme/styles';

const THUMB = 24;
const TRACK_H = 8;

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

function valueToX(value: number, min: number, max: number, width: number) {
  if (width <= 0 || max === min) return 0;
  return ((value - min) / (max - min)) * width;
}

function xToValue(x: number, min: number, max: number, width: number, step: number) {
  if (width <= 0) return min;
  const ratio = clamp(x / width, 0, 1);
  const raw = min + ratio * (max - min);
  const stepped = Math.round(raw / step) * step;
  return clamp(stepped, min, max);
}

type SingleProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  formatValue?: (value: number) => string;
  footLeft?: string;
  footRight?: string;
  compact?: boolean;
  onChange: (v: number) => void;
  error?: string;
};

/** Single-line drag slider. */
export function RangeStepper({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  formatValue,
  footLeft,
  footRight,
  compact = false,
  onChange,
  error,
}: SingleProps) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const leftRef = useRef(0);
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);

  const readout = formatValue
    ? formatValue(value)
    : max >= 500 && value >= 500
      ? '0 - Anywhere'
      : `0 - ${value}${suffix}`;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    widthRef.current = w;
    setWidth(w);
    trackRef.current?.measureInWindow((x) => {
      leftRef.current = x;
    });
  };

  const applyPageX = (pageX: number) => {
    onChange(xToValue(pageX - leftRef.current, min, max, widthRef.current, step));
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          trackRef.current?.measureInWindow((x) => {
            leftRef.current = x;
            applyPageX(evt.nativeEvent.pageX);
          });
        },
        onPanResponderMove: (evt) => {
          applyPageX(evt.nativeEvent.pageX);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [max, min, onChange, step],
  );

  const x = valueToX(value, min, max, width);

  const thumb = compact ? 20 : THUMB;
  const hitH = compact ? 34 : 44;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, compact && styles.labelCompact]}>{label}</Text>
        <Text style={[styles.readout, compact && styles.readoutCompact]} numberOfLines={1}>
          {readout}
        </Text>
      </View>
      <View
        ref={trackRef}
        style={[styles.hit, { height: hitH }]}
        onLayout={onLayout}
        {...pan.panHandlers}
        accessibilityRole="adjustable"
        accessibilityValue={{ min, max, now: value }}
      >
        <View style={styles.trackBg} />
        <View style={[styles.trackFill, { width: Math.max(0, x) }]} />
        <View
          style={[
            styles.thumb,
            {
              width: thumb,
              height: thumb,
              borderRadius: thumb / 2,
              top: (hitH - thumb) / 2,
              left: clamp(x - thumb / 2, 0, Math.max(0, width - thumb)),
            },
          ]}
        />
      </View>
      {footLeft || footRight ? (
        <View style={styles.footRow}>
          <Text style={styles.footText}>{footLeft ?? ''}</Text>
          <Text style={styles.footText}>{footRight ?? ''}</Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

type DualProps = {
  label: string;
  minValue: number;
  maxValue: number;
  min: number;
  max: number;
  compact?: boolean;
  onChangeMin: (v: number) => void;
  onChangeMax: (v: number) => void;
  error?: string;
};

/** Dual thumbs on one track — drag either handle. */
export function DualAgeStepper({
  label,
  minValue,
  maxValue,
  min,
  max,
  compact = false,
  onChangeMin,
  onChangeMax,
  error,
}: DualProps) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const leftRef = useRef(0);
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);
  const active = useRef<'min' | 'max' | null>(null);
  const minRef = useRef(minValue);
  const maxRef = useRef(maxValue);
  minRef.current = minValue;
  maxRef.current = maxValue;

  const lo = Math.min(minValue, maxValue);
  const hi = Math.max(minValue, maxValue);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    widthRef.current = w;
    setWidth(w);
    trackRef.current?.measureInWindow((x) => {
      leftRef.current = x;
    });
  };

  const applyPageX = (pageX: number) => {
    const localX = pageX - leftRef.current;
    const v = xToValue(localX, min, max, widthRef.current, 1);
    if (active.current === 'min') {
      onChangeMin(Math.min(v, maxRef.current));
    } else if (active.current === 'max') {
      onChangeMax(Math.max(v, minRef.current));
    }
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          trackRef.current?.measureInWindow((x) => {
            leftRef.current = x;
            const localX = evt.nativeEvent.pageX - x;
            const minX = valueToX(minRef.current, min, max, widthRef.current);
            const maxX = valueToX(maxRef.current, min, max, widthRef.current);
            active.current =
              Math.abs(localX - minX) <= Math.abs(localX - maxX) ? 'min' : 'max';
            applyPageX(evt.nativeEvent.pageX);
          });
        },
        onPanResponderMove: (evt) => {
          applyPageX(evt.nativeEvent.pageX);
        },
        onPanResponderRelease: () => {
          active.current = null;
        },
        onPanResponderTerminate: () => {
          active.current = null;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [max, min, onChangeMax, onChangeMin],
  );

  const minX = valueToX(minValue, min, max, width);
  const maxX = valueToX(maxValue, min, max, width);
  const fillLeft = Math.min(minX, maxX);
  const fillWidth = Math.abs(maxX - minX);
  const thumb = compact ? 20 : THUMB;
  const hitH = compact ? 34 : 44;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, compact && styles.labelCompact]}>{label}</Text>
        <Text style={[styles.readout, compact && styles.readoutCompact]} numberOfLines={1}>
          {lo} – {hi}
        </Text>
      </View>
      <View
        ref={trackRef}
        style={[styles.hit, { height: hitH }]}
        onLayout={onLayout}
        {...pan.panHandlers}
        accessibilityRole="adjustable"
        accessibilityValue={{ text: `${lo} to ${hi}` }}
      >
        <View style={styles.trackBg} />
        <View style={[styles.trackFill, { left: fillLeft, width: fillWidth }]} />
        <View
          style={[
            styles.thumb,
            {
              width: thumb,
              height: thumb,
              borderRadius: thumb / 2,
              top: (hitH - thumb) / 2,
              left: clamp(minX - thumb / 2, 0, Math.max(0, width - thumb)),
            },
          ]}
        />
        <View
          style={[
            styles.thumb,
            {
              width: thumb,
              height: thumb,
              borderRadius: thumb / 2,
              top: (hitH - thumb) / 2,
              left: clamp(maxX - thumb / 2, 0, Math.max(0, width - thumb)),
            },
          ]}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  wrapCompact: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    flexShrink: 0,
    color: colors.heading,
    fontSize: 14,
    fontWeight: '700',
  },
  labelCompact: {
    fontSize: 13,
  },
  readout: {
    flexShrink: 1,
    color: colors.accentBright,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
  readoutCompact: {
    fontSize: 12.5,
  },
  hit: {
    height: 44,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
    zIndex: 0,
  },
  trackBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: TRACK_H,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  trackFill: {
    position: 'absolute',
    height: TRACK_H,
    borderRadius: 999,
    backgroundColor: colors.accentBright,
  },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.accentBright,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    top: (44 - THUMB) / 2,
    shadowColor: '#c83658',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  footRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -2,
  },
  footText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  error: {
    color: colors.danger,
    fontSize: 12.5,
  },
});
