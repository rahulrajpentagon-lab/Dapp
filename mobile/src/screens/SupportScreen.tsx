import { appErrorMessage } from '../utils/appFailure';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import {
  createSupportTicket,
  fetchSupportTickets,
  type SupportTicket,
} from '../api/support';
import { AppTopBar } from '../components/AppTopBar';
import { useAuth } from '../context/AuthContext';
import type { AppStackParamList } from '../navigation/types';
import { colors, radius, shared, spacing } from '../theme/styles';

const STATUS_COLOR: Record<string, string> = {
  open: '#1d4ed8',
  in_progress: '#c2410c',
  awaiting_user: '#7e22ce',
  resolved: '#15803d',
  closed: '#4b5563',
};

function when(value?: string | null) {
  if (!value) return '';
  const { formatIst } = require('../utils/ist') as typeof import('../utils/ist');
  return formatIst(value);
}

export function SupportScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<AppStackParamList, 'Support'>>();
  const { user } = useAuth();
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchSupportTickets();
      setTickets(res.tickets || []);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load your tickets.'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user?.email) setEmail((current) => current || user.email);
      void load();
    }, [load, user?.email]),
  );

  const submit = async () => {
    setError('');
    setOk('');
    if (!email.trim() || subject.trim().length < 3 || description.trim().length < 10) {
      setError('Enter your email, a subject, and at least a short description.');
      return;
    }
    setBusy(true);
    try {
      const res = await createSupportTicket({
        email: email.trim(),
        subject: subject.trim(),
        description: description.trim(),
      });
      setOk(res.message || `Ticket #${res.reference} submitted.`);
      setSubject('');
      setDescription('');
      await load();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not submit the ticket.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <KeyboardScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {route.params?.tab !== 'tickets' ? (
          <View style={styles.block}>
            <Text style={shared.h2}>Contact Support</Text>
            <Text style={styles.lead}>
              Tell us what went wrong. We email you when the ticket is updated.
            </Text>
            {error ? <Text style={shared.fieldError}>{error}</Text> : null}
            {ok ? <Text style={styles.ok}>{ok}</Text> : null}
            <Text style={shared.label}>Email address</Text>
            <TextInput
              style={shared.input}
              value={email}
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={setEmail}
            />
            <Text style={shared.label}>Issue subject</Text>
            <TextInput style={shared.input} value={subject} onChangeText={setSubject} maxLength={160} />
            <Text style={shared.label}>Describe your issue</Text>
            <TextInput
              style={[shared.input, styles.area]}
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={5000}
              textAlignVertical="top"
            />
            <Pressable
              style={[styles.button, busy && styles.buttonOff]}
              disabled={busy}
              onPress={() => void submit()}
            >
              <Text style={styles.buttonText}>{busy ? 'Sending…' : 'Submit ticket'}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.block}>
          <Text style={shared.h2}>My support tickets</Text>
          {tickets.length === 0 ? (
            <Text style={shared.muted}>You have not submitted a ticket yet.</Text>
          ) : null}
          {tickets.map((ticket) => (
            <Pressable
              key={ticket.id}
              style={styles.card}
              onPress={() => navigation.navigate('SupportTicket', { id: ticket.id })}
            >
              <View style={styles.cardTop}>
                <Text style={styles.ref}>#{ticket.reference}</Text>
                <Text style={[styles.badge, { backgroundColor: STATUS_COLOR[ticket.status] || '#1d4ed8' }]}>
                  {ticket.statusLabel}
                </Text>
              </View>
              <Text style={styles.subject}>{ticket.subject}</Text>
              <Text style={styles.meta}>{when(ticket.updatedAt)}</Text>
            </Pressable>
          ))}
        </View>
      </KeyboardScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 48, gap: 18 },
  block: { gap: 8 },
  lead: { color: colors.muted, marginBottom: 6 },
  area: { minHeight: 120, paddingTop: 12 },
  button: {
    marginTop: 8,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOff: { opacity: 0.6 },
  buttonText: { color: colors.white, fontWeight: '800', fontSize: 16 },
  ok: { color: colors.success, fontWeight: '700' },
  card: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.elev,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  ref: { color: colors.heading, fontWeight: '800' },
  subject: { color: colors.text, fontSize: 15 },
  meta: { color: colors.softText, fontSize: 12 },
  badge: {
    color: '#fff',
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '800',
  },
});
