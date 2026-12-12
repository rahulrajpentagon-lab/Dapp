import { appErrorMessage } from '../utils/appFailure';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  AdminCoinSettings,
  fetchAdminCoinSettings,
  updateAdminCoinSettings,
} from '../api/admin';
import { Button } from '../components/Button';
import { Loading } from '../components/Loading';
import { Surface } from '../components/Surface';
import { colors, shared, spacing } from '../theme/styles';

const BUY_FIELDS: { key: keyof AdminCoinSettings; label: string; help: string }[] = [
  { key: 'coinPackCoins', label: 'Wallet credit amount (INR)', help: 'Exact INR amount added after verified payment' },
  { key: 'coinPackPriceInr', label: 'Top-up price (INR)', help: 'Amount charged for this wallet top-up' },
];

const SPEND_FIELDS: { key: keyof AdminCoinSettings; label: string; help: string }[] = [
  { key: 'messageCoins', label: 'Message (₹)', help: 'INR deducted per paid chat message' },
  { key: 'voiceMessageCoins', label: 'Voice note (₹)', help: 'INR deducted per voice note (defaults to message rate)' },
  { key: 'audioCoinsPerMin', label: 'Audio call (₹/min)', help: 'INR per minute of voice call' },
  {
    key: 'videoOpenCoinsPerMin',
    label: 'Video call (₹/min)',
    help: 'INR per minute of video call',
  },
];

const CHAT_PRIVACY_FIELDS: { key: keyof AdminCoinSettings; label: string; help: string }[] = [
  {
    key: 'chatVoiceMaxSeconds',
    label: 'Voice note max seconds',
    help: 'Maximum recording length for chat voice notes (default 10)',
  },
  {
    key: 'chatVoicePlaybackLimit',
    label: 'Voice playback limit',
    help: 'Deletes after this many complete plays by the receiver (default 1)',
  },
  {
    key: 'chatTextTtlSeconds',
    label: 'Text auto-delete (seconds)',
    help: 'Chat texts expire after this many seconds (e.g. 86400 = 24h)',
  },
  {
    key: 'chatImageViewTtlSeconds',
    label: 'Photo view TTL (seconds)',
    help: 'Photos vanish this many seconds after first open',
  },
];

const LOW_BALANCE_NUMBER_FIELDS: { key: keyof AdminCoinSettings; label: string; help: string }[] = [
  {
    key: 'lowBalanceThresholdInr',
    label: 'Low-balance threshold (₹)',
    help: 'Popup when wallet INR is at or below this amount (default 5)',
  },
  {
    key: 'lowBalanceCooldownSeconds',
    label: 'Popup cooldown (seconds)',
    help: 'Minimum seconds between soft low-balance reminders (default 300)',
  },
];

const EARN_FIELDS: { key: keyof AdminCoinSettings; label: string; help: string }[] = [
  { key: 'womanEarnChatInr', label: 'Chat gross (₹)', help: 'Gross ₹ per message before split' },
  { key: 'womanEarnVoiceInr', label: 'Audio gross (₹/min)', help: 'Gross ₹ per minute before split' },
  {
    key: 'womanEarnVideoOpenInr',
    label: 'Video call gross (₹/min)',
    help: 'Gross ₹ per minute before split',
  },
];

function FieldList({
  fields,
  form,
  setForm,
}: {
  fields: { key: keyof AdminCoinSettings; label: string; help: string }[];
  form: AdminCoinSettings;
  setForm: React.Dispatch<React.SetStateAction<AdminCoinSettings | null>>;
}) {
  return (
    <>
      {fields.map((f) => (
        <View key={f.key} style={styles.field}>
          <Text style={styles.label}>{f.label}</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={String(form[f.key] ?? 0)}
            onChangeText={(t) => {
              const n = Number(t.replace(/[^0-9.]/g, ''));
              setForm((prev) => (prev ? { ...prev, [f.key]: Number.isFinite(n) ? n : 0 } : prev));
            }}
            placeholderTextColor={colors.softText}
          />
          <Text style={styles.hint}>{f.help}</Text>
        </View>
      ))}
    </>
  );
}

export function AdminCoinSettingsScreen() {
  const [form, setForm] = useState<AdminCoinSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchAdminCoinSettings();
      const packCoins = res.settings.coinPackCoins || 49;
      const packPrice = res.settings.coinPackPriceInr || 49;
      const coinPrice =
        res.settings.coinPriceInr ?? (packCoins > 0 ? packPrice / packCoins : 1);
      setForm({
        ...res.settings,
        coinPriceInr: Number(Number(coinPrice).toFixed(4)),
        voiceMessageCoins: res.settings.voiceMessageCoins ?? res.settings.messageCoins,
        chatVoiceMaxSeconds: res.settings.chatVoiceMaxSeconds ?? 10,
        chatVoicePlaybackLimit: res.settings.chatVoicePlaybackLimit ?? 1,
        chatTextTtlSeconds: res.settings.chatTextTtlSeconds ?? 86400,
        chatImageViewTtlSeconds: res.settings.chatImageViewTtlSeconds ?? 10,
        lowBalancePopupEnabled: res.settings.lowBalancePopupEnabled !== false,
        lowBalanceThresholdInr: res.settings.lowBalanceThresholdInr ?? 5,
        lowBalanceTitle: res.settings.lowBalanceTitle || 'Your balance is low',
        lowBalanceMessage:
          res.settings.lowBalanceMessage ||
          'You have ₹{balance} left. Top up now so your chats and calls are not interrupted.',
        lowBalanceCooldownSeconds: res.settings.lowBalanceCooldownSeconds ?? 300,
        womanSharePct: res.settings.womanSharePct ?? 80,
        adminCommissionPct: res.settings.adminCommissionPct ?? 20,
      });
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load wallet rates.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const syncCoinPrice = (coinPrice: number) => {
    const n = Number.isFinite(coinPrice) ? Math.max(0.0001, coinPrice) : 1;
    setForm((prev) => {
      if (!prev) return prev;
      const packCoins = prev.coinPackCoins > 0 ? prev.coinPackCoins : 49;
      return {
        ...prev,
        coinPriceInr: Number(n.toFixed(4)),
        coinPackPriceInr: Number((packCoins * n).toFixed(4)),
      };
    });
  };

  const syncSplit = (key: 'womanSharePct' | 'adminCommissionPct', value: number) => {
    const n = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
    setForm((prev) => {
      if (!prev) return prev;
      if (key === 'womanSharePct') {
        return { ...prev, womanSharePct: n, adminCommissionPct: Math.round((100 - n) * 100) / 100 };
      }
      return { ...prev, adminCommissionPct: n, womanSharePct: Math.round((100 - n) * 100) / 100 };
    });
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError('');
    setOk('');
    try {
      const res = await updateAdminCoinSettings(form);
      if (res.settings) {
        setForm({
          ...res.settings,
          womanSharePct: res.settings.womanSharePct ?? 80,
          adminCommissionPct: res.settings.adminCommissionPct ?? 20,
        });
      }
      setOk('INR wallet rates and revenue split saved.');
    } catch (e) {
      setError(appErrorMessage(e, 'Save failed.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !form) return <Loading full label="Loading INR wallet settings…" />;
  if (!form) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Text style={shared.muted}>{error || 'Not found'}</Text>
      </View>
    );
  }

  return (
    <KeyboardScrollView style={shared.screen} contentContainerStyle={styles.pad}>
      <Surface>
        <Text style={shared.eyebrow}>Billing</Text>
        <Text style={styles.title}>Wallet & INR rates</Text>
        <Text style={styles.help}>
          Edit pack price, 80/20 revenue split (adjustable), and talk rates.
        </Text>

        <Text style={styles.section}>Recharge amounts (INR)</Text>
        <FieldList fields={BUY_FIELDS} form={form} setForm={setForm} />

        <Text style={styles.section}>Member charges (INR)</Text>
        <FieldList fields={SPEND_FIELDS} form={form} setForm={setForm} />

        <Text style={styles.section}>Revenue split (%)</Text>
        <Text style={styles.hint}>Default 80% woman · 20% admin. Changing one fills the other.</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Woman share (%)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={String(form.womanSharePct ?? 80)}
            onChangeText={(t) => syncSplit('womanSharePct', Number(t.replace(/[^0-9.]/g, '')))}
            placeholderTextColor={colors.softText}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Admin commission (%)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={String(form.adminCommissionPct ?? 20)}
            onChangeText={(t) => syncSplit('adminCommissionPct', Number(t.replace(/[^0-9.]/g, '')))}
            placeholderTextColor={colors.softText}
          />
        </View>

        <Text style={styles.section}>Gross talk rates (₹)</Text>
        <FieldList fields={EARN_FIELDS} form={form} setForm={setForm} />

        <Text style={styles.section}>Chat voice notes</Text>
        <FieldList fields={CHAT_PRIVACY_FIELDS} form={form} setForm={setForm} />

        <Text style={styles.section}>Low-balance notification</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Enable low-balance popup</Text>
          <TextInput
            style={styles.input}
            value={form.lowBalancePopupEnabled === false ? '0' : '1'}
            onChangeText={(t) =>
              setForm((prev) =>
                prev ? { ...prev, lowBalancePopupEnabled: t.trim() !== '0' && t.trim().toLowerCase() !== 'false' } : prev,
              )
            }
            placeholder="1 = on, 0 = off"
            placeholderTextColor={colors.softText}
          />
          <Text style={styles.hint}>Use 1 to enable or 0 to disable the recharge reminder popup.</Text>
        </View>
        <FieldList fields={LOW_BALANCE_NUMBER_FIELDS} form={form} setForm={setForm} />
        <View style={styles.field}>
          <Text style={styles.label}>Popup title</Text>
          <TextInput
            style={styles.input}
            value={String(form.lowBalanceTitle ?? '')}
            onChangeText={(t) => setForm((prev) => (prev ? { ...prev, lowBalanceTitle: t } : prev))}
            placeholderTextColor={colors.softText}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Popup message</Text>
          <TextInput
            style={styles.input}
            value={String(form.lowBalanceMessage ?? '')}
            onChangeText={(t) => setForm((prev) => (prev ? { ...prev, lowBalanceMessage: t } : prev))}
            placeholderTextColor={colors.softText}
          />
          <Text style={styles.hint}>Placeholders: {'{balance}'} and {'{threshold}'}.</Text>
        </View>

        {error ? <Text style={shared.fieldError}>{error}</Text> : null}
        {ok ? <Text style={styles.ok}>{ok}</Text> : null}

        <Button title="Save INR rates" block loading={saving} onPress={() => void save()} />
      </Surface>
    </KeyboardScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, paddingBottom: 48 },
  title: { color: colors.heading, fontSize: 20, fontWeight: '600', marginBottom: 6 },
  help: { color: colors.muted, lineHeight: 20, marginBottom: 16 },
  section: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 10,
  },
  field: { marginBottom: 14 },
  label: { color: colors.heading, fontWeight: '700', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.soft,
    borderRadius: 12,
    color: colors.heading,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontWeight: '700',
  },
  hint: { color: colors.softText, fontSize: 12, marginTop: 4, marginBottom: 8 },
  preview: { color: colors.muted, fontSize: 12, lineHeight: 18, marginBottom: 14 },
  ok: { color: colors.success, fontWeight: '700', marginBottom: 10 },
});
