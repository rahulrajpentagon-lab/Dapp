import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingLayout } from './KeyboardAvoidingLayout';
import { KeyboardScrollView } from './KeyboardScrollView';
import { appErrorMessage } from '../utils/appFailure';
import { reportMember } from '../api/profile';
import { colors, shared, spacing } from '../theme/styles';
import { Button } from './Button';

const reasons = [
  ['suspected_underage', 'Suspected underage user'],
  ['child_grooming', 'Child grooming'],
  ['child_exploitation', 'Child sexual abuse and exploitation'],
  ['inappropriate_content', 'Inappropriate content'],
] as const;

export type ReportTarget = { id: number; name?: string; messageId?: number };

export function ReportMemberDialog({ target, onClose, onReported }: {
  target: ReportTarget;
  onClose: () => void;
  onReported?: () => void;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (sending || !reason) return;
    setSending(true);
    setError('');
    try {
      const result = await reportMember(target.id, { reason, details: details.trim(), messageId: target.messageId });
      onReported?.();
      onClose();
      const message = result.reference ? `Report #${result.reference} submitted.` : 'Thank you for reporting this concern.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Report submitted', message);
    } catch (cause) {
      setError(appErrorMessage(cause, 'Could not send your report.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={sending ? undefined : onClose}>
      <KeyboardAvoidingLayout style={styles.backdrop} contentStyle={styles.center}>
        <KeyboardScrollView style={styles.card} contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets={false}>
          <Text accessibilityRole="header" style={shared.heading}>{target.messageId ? 'Report message' : 'Report member'}</Text>
          <Text style={shared.muted}>{target.name || 'Choose the reason for your report.'}</Text>
          {reasons.map(([key, label]) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: reason === key }}
              onPress={() => setReason(key)} style={[styles.choice, reason === key && styles.selected]}>
              <Text style={styles.choiceText}>{label}</Text>
            </Pressable>
          ))}
          <TextInput accessibilityLabel="Details (optional)" style={shared.input} placeholder="Details (optional)"
            placeholderTextColor={colors.muted} value={details} onChangeText={setDetails} multiline maxLength={1000} />
          <Text style={shared.muted}>Do not attach or share suspected child sexual abuse material.</Text>
          {error ? <Text accessibilityLiveRegion="polite" style={shared.fieldError}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button title="Cancel" variant="ghost" onPress={onClose} disabled={sending} />
            <Button title="Submit report" onPress={() => void submit()} disabled={!reason} loading={sending} />
          </View>
        </KeyboardScrollView>
      </KeyboardAvoidingLayout>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a' },
  center: { justifyContent: 'center', alignItems: 'center', padding: spacing.md },
  card: { width: '100%', maxWidth: 440, flexGrow: 0, borderRadius: 20, backgroundColor: colors.elev },
  content: { padding: spacing.lg, gap: spacing.sm },
  choice: { padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  choiceText: { color: colors.heading, fontSize: 14, fontWeight: '600' },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.sm },
});
