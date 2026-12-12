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
import { useFocusEffect, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { fetchSupportTicket, replySupportTicket, type SupportTicket } from '../api/support';
import { AppTopBar } from '../components/AppTopBar';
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

export function SupportTicketScreen() {
  const route = useRoute<RouteProp<AppStackParamList, 'SupportTicket'>>();
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchSupportTicket(route.params.id);
      setTicket(res.ticket);
      setError('');
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load this ticket.'));
    }
  }, [route.params.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const send = async () => {
    if (body.trim().length < 2) {
      setError('Write a short reply.');
      return;
    }
    setBusy(true);
    setError('');
    setOk('');
    try {
      const res = await replySupportTicket(route.params.id, body.trim());
      setTicket(res.ticket);
      setBody('');
      setOk(res.message || 'Reply sent.');
    } catch (e) {
      setError(appErrorMessage(e, 'Could not send the reply.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <KeyboardScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Text style={shared.fieldError}>{error}</Text> : null}
        {ticket ? (
          <>
            <Text style={styles.ref}>#{ticket.reference}</Text>
            <Text style={shared.h2}>{ticket.subject}</Text>
            <Text style={[styles.badge, { backgroundColor: STATUS_COLOR[ticket.status] || '#1d4ed8' }]}>
              {ticket.statusLabel}
            </Text>
            <Text style={styles.meta}>Opened {when(ticket.createdAt)}</Text>
            <Text style={styles.meta}>Updated {when(ticket.updatedAt)}</Text>
            <View style={styles.card}>
              <Text style={styles.meta}>Contact email: {ticket.email}</Text>
              <Text style={styles.body}>{ticket.description}</Text>
              {ticket.adminResponse ? (
                <View style={styles.response}>
                  <Text style={styles.responseTitle}>Latest support response</Text>
                  <Text style={styles.body}>{ticket.adminResponse}</Text>
                </View>
              ) : null}
            </View>
            {(ticket.replies || []).map((reply) => (
              <View
                key={reply.id}
                style={[styles.card, reply.authorType === 'admin' && styles.adminCard]}
              >
                <Text style={styles.responseTitle}>
                  {reply.authorType === 'admin' ? 'Ixoya Support' : 'You'}
                </Text>
                {reply.body ? <Text style={styles.body}>{reply.body}</Text> : null}
                {reply.statusToLabel ? (
                  <Text style={styles.meta}>Status set to {reply.statusToLabel}</Text>
                ) : null}
                <Text style={styles.meta}>{when(reply.createdAt)}</Text>
              </View>
            ))}
            {ok ? <Text style={styles.ok}>{ok}</Text> : null}
            {ticket.status === 'closed' ? (
              <Text style={shared.muted}>This ticket is closed. Submit a new ticket if you still need help.</Text>
            ) : (
              <>
                <Text style={shared.label}>Add a reply</Text>
                <TextInput
                  style={[shared.input, styles.area]}
                  value={body}
                  onChangeText={setBody}
                  multiline
                  maxLength={5000}
                  textAlignVertical="top"
                />
                <Pressable
                  style={[styles.button, busy && styles.buttonOff]}
                  disabled={busy}
                  onPress={() => void send()}
                >
                  <Text style={styles.buttonText}>{busy ? 'Sending…' : 'Send reply'}</Text>
                </Pressable>
              </>
            )}
          </>
        ) : null}
      </KeyboardScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 48, gap: 8 },
  ref: { color: '#9fd0ff', fontWeight: '800' },
  badge: {
    alignSelf: 'flex-start',
    color: '#fff',
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '800',
  },
  meta: { color: colors.softText, fontSize: 12 },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  card: {
    marginTop: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.elev,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  adminCard: { borderColor: 'rgba(125, 222, 176, 0.45)' },
  response: { marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 4 },
  responseTitle: { color: colors.heading, fontWeight: '800' },
  area: { minHeight: 100, paddingTop: 12 },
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
});
