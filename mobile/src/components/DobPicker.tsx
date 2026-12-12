import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme/styles';

type Props = {
  value: string; // YYYY-MM-DD
  onChange: (iso: string) => void;
  error?: string;
  label?: string;
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const ITEM_H = 44;
const VISIBLE = 5;
const PAD = ((VISIBLE - 1) / 2) * ITEM_H;

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function formatDisplay(iso: string) {
  if (!iso || iso.length < 10) return '';
  const [y, m, d] = iso.split('-');
  const month = MONTHS[Number(m) - 1];
  if (!month || !y || !d) return '';
  return `${Number(d)} ${month} ${y}`;
}

type ColumnProps = {
  options: string[];
  index: number;
  onIndex: (i: number) => void;
  wide?: boolean;
};

function WheelColumn({ options, index, onIndex, wide }: ColumnProps) {
  const ref = useRef<ScrollViewInstance | null>(null);
  const settling = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      ref.current?.scrollTo({ y: index * ITEM_H, animated: false });
    }, 16);
    return () => clearTimeout(t);
  }, [index, options.length]);

  const snap = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (settling.current) return;
    const y = e.nativeEvent.contentOffset.y;
    const next = Math.max(0, Math.min(options.length - 1, Math.round(y / ITEM_H)));
    settling.current = true;
    ref.current?.scrollTo({ y: next * ITEM_H, animated: true });
    if (next !== index) onIndex(next);
    setTimeout(() => {
      settling.current = false;
    }, 120);
  };

  return (
    <View style={[styles.col, wide && styles.colWide]}>
      <View style={styles.colHighlight} pointerEvents="none" />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        onMomentumScrollEnd={snap}
        onScrollEndDrag={snap}
        contentContainerStyle={{ paddingVertical: PAD }}
      >
        {options.map((opt, i) => {
          const on = i === index;
          return (
            <Pressable
              key={`${opt}-${i}`}
              style={styles.item}
              onPress={() => {
                onIndex(i);
                ref.current?.scrollTo({ y: i * ITEM_H, animated: true });
              }}
            >
              <Text style={[styles.itemText, on && styles.itemTextOn]} numberOfLines={1}>
                {opt}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function DobPicker({ value, onChange, error, label = 'Date of birth' }: Props) {
  const insets = useSafeAreaInsets();
  const now = new Date();
  const maxYear = now.getFullYear() - 18;
  const years = useMemo(
    () => Array.from({ length: 60 }, (_, i) => String(maxYear - i)),
    [maxYear],
  );

  const [open, setOpen] = useState(false);

  const parse = (iso: string) => {
    const [y, m, d] = (iso || '').split('-');
    const year = y?.length === 4 ? y : String(maxYear - 7);
    const month = m?.length === 2 ? m : '01';
    let day = d?.length === 2 ? d : '01';
    const maxD = daysInMonth(Number(year), Number(month));
    if (Number(day) > maxD) day = String(maxD).padStart(2, '0');
    return { year, month, day };
  };

  const initial = parse(value);
  const [draftY, setDraftY] = useState(initial.year);
  const [draftM, setDraftM] = useState(initial.month);
  const [draftD, setDraftD] = useState(initial.day);

  const openSheet = () => {
    Keyboard.dismiss();
    const next = parse(value);
    setDraftY(next.year);
    setDraftM(next.month);
    setDraftD(next.day);
    setOpen(true);
  };

  const dayCount = daysInMonth(Number(draftY), Number(draftM));
  const days = Array.from({ length: dayCount }, (_, i) => String(i + 1).padStart(2, '0'));
  const dayIndex = Math.min(Number(draftD) - 1, dayCount - 1);
  const monthIndex = Math.max(0, Number(draftM) - 1);
  const yearIndex = Math.max(0, years.indexOf(draftY));

  const display = formatDisplay(value);

  const confirm = () => {
    const safeDay = String(Math.min(Number(draftD), dayCount)).padStart(2, '0');
    onChange(`${draftY}-${draftM}-${safeDay}`);
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        style={[styles.trigger, error ? styles.triggerError : null, display ? styles.triggerOn : null]}
        onPress={openSheet}
      >
        <Ionicons
          name="calendar-outline"
          size={18}
          color={display ? colors.accentBright : colors.muted}
        />
        <Text style={[styles.triggerValue, !display && styles.placeholder]} numberOfLines={1}>
          {display || 'Select date'}
        </Text>
        <Ionicons name="chevron-down" size={16} color={colors.muted} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Date of birth</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10} style={styles.cancelBtn}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </Pressable>
            </View>

            <View style={styles.preview}>
              <Text style={styles.previewText}>
                {Number(draftD)} {MONTHS[monthIndex]} {draftY}
              </Text>
            </View>

            <View style={styles.wheels}>
              <WheelColumn
                options={days.map((d) => String(Number(d)))}
                index={Math.max(0, dayIndex)}
                onIndex={(i) => setDraftD(days[i])}
              />
              <WheelColumn
                options={MONTHS}
                index={monthIndex}
                wide
                onIndex={(i) => {
                  const nm = String(i + 1).padStart(2, '0');
                  const maxD = daysInMonth(Number(draftY), i + 1);
                  setDraftM(nm);
                  if (Number(draftD) > maxD) setDraftD(String(maxD).padStart(2, '0'));
                }}
              />
              <WheelColumn
                options={years}
                index={yearIndex >= 0 ? yearIndex : 0}
                onIndex={(i) => {
                  const ny = years[i];
                  const maxD = daysInMonth(Number(ny), Number(draftM));
                  setDraftY(ny);
                  if (Number(draftD) > maxD) setDraftD(String(maxD).padStart(2, '0'));
                }}
              />
            </View>

            <View style={styles.footer}>
              <Pressable
                style={({ pressed }) => [styles.doneBtn, pressed && styles.doneBtnPressed]}
                onPress={confirm}
                accessibilityRole="button"
                accessibilityLabel="Done"
              >
                <Text style={styles.doneBtnText}>Done</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { color: colors.text, fontSize: 14.5, fontWeight: '700' },
  trigger: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  triggerOn: {
    borderColor: 'rgba(255, 141, 163, 0.4)',
  },
  triggerError: { borderColor: colors.danger },
  triggerValue: {
    flex: 1,
    color: colors.heading,
    fontSize: 15,
    fontWeight: '600',
  },
  placeholder: {
    color: colors.softText,
    fontWeight: '500',
  },
  error: { color: colors.danger, fontSize: 12.5 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#1a1018',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginTop: 10,
    marginBottom: 4,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  sheetTitle: {
    color: colors.heading,
    fontSize: 17,
    fontWeight: '800',
  },
  cancelBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  preview: {
    alignItems: 'center',
    paddingVertical: 8,
    marginHorizontal: 18,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 75, 145, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.22)',
  },
  previewText: {
    color: colors.heading,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  wheels: {
    height: ITEM_H * VISIBLE,
    flexDirection: 'row',
    marginHorizontal: 12,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.elev,
  },
  col: {
    flex: 1,
    position: 'relative',
  },
  colWide: { flex: 1.55 },
  colHighlight: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: PAD,
    height: ITEM_H,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 75, 145, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.28)',
    zIndex: 1,
  },
  item: {
    height: ITEM_H,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    zIndex: 2,
  },
  itemText: {
    color: 'rgba(255,247,251,0.38)',
    fontSize: 16,
    fontWeight: '600',
  },
  itemTextOn: {
    color: colors.heading,
    fontSize: 18,
    fontWeight: '800',
  },
  footer: {
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  doneBtn: {
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ff4b91',
    shadowColor: '#ff4b91',
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  doneBtnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  doneBtnText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
