import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/styles';

type Props = {
  label?: string;
  placeholder?: string;
  values: string[];
  options: string[];
  onChange: (values: string[]) => void;
  error?: string;
  sheetTitle?: string;
  sheetSubtitle?: string;
};

export function MultiSelectDropdown({
  label,
  placeholder = 'Select…',
  values,
  options,
  onChange,
  error,
  sheetTitle = 'Select Languages',
  sheetSubtitle = 'Choose one or more languages',
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const sheetWidth = Math.min(width - 16, 440);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, search]);

  const toggle = (opt: string) => {
    if (values.includes(opt)) onChange(values.filter((v) => v !== opt));
    else onChange([...values, opt]);
  };

  const close = () => {
    setSearch('');
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        onPress={() => {
          Keyboard.dismiss();
          setSearch('');
          setOpen(true);
        }}
        style={[styles.trigger, error ? styles.triggerError : null]}
      >
        <View style={styles.triggerIcon}>
          <Text style={styles.triggerIconText}>Aa</Text>
        </View>
        <Text style={[styles.triggerText, !values.length && styles.placeholder]} numberOfLines={2}>
          {values.length ? values.join(', ') : placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Dismiss">
          <Pressable
            style={[
              styles.sheet,
              {
                width: sheetWidth,
                maxHeight: Math.min(height * 0.62, 520),
                paddingBottom: Math.max(insets.bottom, 10) + 8,
              },
            ]}
            onPress={(e) => e.stopPropagation?.()}
          >
            <View style={styles.handle} />

            <View style={styles.sheetHeadRow}>
              <View style={styles.sheetHeadIcon}>
                <Text style={styles.sheetHeadIconText}>Aあ</Text>
              </View>
              <View style={styles.sheetHeadCopy}>
                <Text style={styles.sheetTitle}>{sheetTitle}</Text>
                <Text style={styles.sheetBlurb}>{sheetSubtitle}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
                onPress={close}
              >
                <Ionicons name="close" size={16} color={colors.heading} />
              </Pressable>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search" size={16} color={colors.muted} style={styles.searchIcon} />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search language..."
                placeholderTextColor={colors.softText}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
            </View>

            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {filtered.map((opt) => {
                const selected = values.includes(opt);
                return (
                  <Pressable
                    key={opt}
                    style={({ pressed }) => [
                      styles.option,
                      selected && styles.optionActive,
                      pressed && styles.optionPressed,
                    ]}
                    onPress={() => toggle(opt)}
                  >
                    <View style={[styles.check, selected && styles.checkOn]}>
                      {selected ? <Ionicons name="checkmark" size={13} color="#ffffff" /> : null}
                    </View>
                    <Text style={[styles.optionText, selected && styles.optionTextActive]}>{opt}</Text>
                  </Pressable>
                );
              })}
              {!filtered.length ? (
                <Text style={styles.emptyText}>No languages match “{search.trim()}”.</Text>
              ) : null}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onChange([])}
                style={styles.clearBtn}
              >
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [styles.doneBtn, pressed && styles.donePressed]}
                onPress={close}
              >
                <Ionicons name="checkmark" size={16} color="#2a0a14" />
                <Text style={styles.done}>
                  Done{values.length ? ` (${values.length})` : ''}
                </Text>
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
  label: { color: colors.heading, fontSize: 13, fontWeight: '600' },
  trigger: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.28)',
    backgroundColor: 'rgba(12, 8, 14, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  triggerIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.18)',
  },
  triggerIconText: {
    color: colors.accentBright,
    fontSize: 11,
    fontWeight: '800',
  },
  triggerError: { borderColor: colors.danger },
  triggerText: { flex: 1, color: colors.heading, fontSize: 13.5, fontWeight: '600' },
  placeholder: { color: colors.softText, fontWeight: '500' },
  error: { color: colors.danger, fontSize: 12.5 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 10, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  sheet: {
    borderRadius: 22,
    paddingTop: 8,
    paddingHorizontal: 14,
    backgroundColor: '#171018',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 205, 0.18)',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginBottom: 12,
  },
  sheetHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  sheetHeadIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBright,
  },
  sheetHeadIconText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  sheetHeadCopy: { flex: 1, minWidth: 0, gap: 2 },
  sheetTitle: { color: colors.heading, fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  sheetBlurb: { color: colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 16 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  searchWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 10,
  },
  searchIcon: {
    position: 'absolute',
    left: 12,
    zIndex: 1,
  },
  searchInput: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    color: colors.heading,
    paddingLeft: 36,
    paddingRight: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  list: { flexGrow: 0, maxHeight: 260 },
  listContent: { gap: 6, paddingBottom: 4 },
  option: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  optionActive: {
    backgroundColor: 'rgba(255, 75, 145, 0.18)',
    borderColor: 'rgba(255, 141, 163, 0.4)',
  },
  optionPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  optionText: { flex: 1, color: colors.heading, fontSize: 15, fontWeight: '600' },
  optionTextActive: { fontWeight: '800' },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  checkOn: {
    backgroundColor: colors.accentBright,
    borderColor: colors.accentBright,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 16,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  clearBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearText: {
    color: colors.accentBright,
    fontWeight: '800',
    fontSize: 14,
  },
  doneBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.accentBright,
  },
  donePressed: { opacity: 0.88 },
  done: { color: '#2a0a14', fontWeight: '800', fontSize: 14 },
});
