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
import { colors } from '../theme/styles';
import { KeyboardAvoidingLayout } from './KeyboardAvoidingLayout';

type Props = {
  label?: string;
  placeholder?: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
};

export function Dropdown({
  label,
  placeholder = 'Select…',
  value,
  options,
  onChange,
  error,
  disabled,
  required,
  icon = 'list',
}: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sheetWidth = Math.min(width - 20, 440);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => o.toLowerCase().includes(term));
  }, [options, q]);

  const close = () => {
    Keyboard.dismiss();
    setOpen(false);
    setQ('');
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={styles.label}>
          {label}
          {required ? <Text style={styles.requiredMark}> *</Text> : null}
        </Text>
      ) : null}
      <Pressable
        disabled={disabled}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={[styles.trigger, error ? styles.triggerError : null, disabled && styles.disabled]}
      >
        <View style={styles.triggerIcon}>
          <Ionicons name={icon} size={15} color={colors.accentBright} />
        </View>
        <Text style={[styles.triggerText, !value && styles.placeholder]} numberOfLines={1}>
          {value || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingLayout style={styles.keyboardAvoider}>
          <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Dismiss">
            <Pressable
              style={[
                styles.sheet,
                {
                  width: sheetWidth,
                  paddingBottom: Math.max(insets.bottom, 12) + 10,
                },
              ]}
              onPress={(e) => e.stopPropagation?.()}
            >
            <View style={styles.handle} />
            <View style={styles.sheetHead}>
              <View style={styles.sheetIcon}>
                <Ionicons name="options-outline" size={20} color="#ff8fab" />
              </View>
              <Text style={styles.sheetTitle}>{label || 'Select'}</Text>
              <Text style={styles.sheetBlurb}>Tap an option to apply</Text>
            </View>

            {options.length > 8 ? (
              <View style={styles.searchWrap}>
                <Ionicons name="search" size={16} color={colors.muted} style={styles.searchIco} />
                <TextInput
                  style={styles.search}
                  placeholder="Search…"
                  placeholderTextColor={colors.softText}
                  value={q}
                  onChangeText={setQ}
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
              </View>
            ) : null}

            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {filtered.map((opt) => {
                const active = value === opt;
                return (
                  <Pressable
                    key={opt}
                    style={({ pressed }) => [
                      styles.option,
                      active && styles.optionActive,
                      pressed && styles.optionPressed,
                    ]}
                    onPress={() => {
                      onChange(opt);
                      close();
                    }}
                  >
                    <Text style={[styles.optionText, active && styles.optionTextActive]}>{opt}</Text>
                    <View style={[styles.check, active && styles.checkOn]}>
                      {active ? <Ionicons name="checkmark" size={14} color="#2a0a14" /> : null}
                    </View>
                  </Pressable>
                );
              })}
              {!filtered.length ? <Text style={styles.empty}>No matches</Text> : null}
            </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingLayout>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  keyboardAvoider: { flex: 1 },
  wrap: { gap: 6 },
  label: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  requiredMark: {
    color: colors.accentBright,
    fontWeight: '700',
  },
  trigger: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.22)',
    backgroundColor: 'rgba(18, 10, 16, 0.55)',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  triggerIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.14)',
  },
  triggerError: { borderColor: colors.danger },
  disabled: { opacity: 0.5 },
  triggerText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  placeholder: { color: colors.softText, fontWeight: '500' },
  error: { color: colors.danger, fontSize: 12.5 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 10, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  sheet: {
    maxHeight: '72%',
    borderRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 14,
    backgroundColor: '#1c141c',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 205, 0.18)',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 12,
  },
  sheetHead: {
    alignItems: 'center',
    paddingHorizontal: 8,
    marginBottom: 14,
  },
  sheetIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 75, 145, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.28)',
    marginBottom: 10,
  },
  sheetTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  sheetBlurb: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  searchWrap: {
    position: 'relative',
    marginBottom: 10,
    justifyContent: 'center',
  },
  searchIco: {
    position: 'absolute',
    left: 12,
    zIndex: 1,
  },
  search: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 141, 163, 0.2)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    color: colors.text,
    paddingLeft: 36,
    paddingRight: 12,
    fontSize: 14,
  },
  list: { maxHeight: 360, flexShrink: 1 },
  listContent: {
    gap: 6,
    paddingBottom: 4,
  },
  option: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  optionActive: {
    backgroundColor: 'rgba(255, 75, 145, 0.16)',
    borderColor: 'rgba(255, 141, 163, 0.35)',
  },
  optionPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  optionText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  optionTextActive: { color: colors.heading, fontWeight: '800' },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.accentBright,
    borderColor: colors.accentBright,
  },
  empty: { color: colors.muted, padding: 16, textAlign: 'center', fontWeight: '600' },
});
