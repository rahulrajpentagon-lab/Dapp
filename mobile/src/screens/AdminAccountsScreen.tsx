import { appErrorMessage } from '../utils/appFailure';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import React, { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { addAdminAccount, fetchAdminAccounts, updateAdminAccount } from '../api/admin';
import { Button } from '../components/Button';
import { useAdmin } from '../context/AdminContext';
import { shared, spacing } from '../theme/styles';

export function AdminAccountsScreen() {
  const { isSuperAdmin } = useAdmin();
  const [accounts, setAccounts] = useState<string[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    void fetchAdminAccounts().then(({ accounts }) => {
      if (active) setAccounts(accounts);
    }).catch((error) => {
      if (active) setError(appErrorMessage(error, 'Could not load admin accounts.'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [isSuperAdmin]);

  const canSave = email.trim().includes('@') && (password.length >= 12 || (!!editing && !password));

  function selectAccount(account: string | null) {
    setEditing(account);
    setEmail(account ?? '');
    setPassword('');
    setError('');
    setNotice('');
  }

  async function saveAccount() {
    if (!canSave || submitting.current) return;
    submitting.current = true;
    setAdding(true);
    setError('');
    setNotice('');
    try {
      const account = editing
        ? await updateAdminAccount(editing, email.trim(), password || undefined)
        : await addAdminAccount(email.trim(), password);
      setAccounts((current) => [...current.filter((address) => address !== editing), account.email].sort());
      selectAccount(null);
      setNotice(account.message);
    } catch (error) {
      setError(appErrorMessage(error, 'Could not save the admin account.'));
    } finally {
      submitting.current = false;
      setAdding(false);
    }
  }

  return (
    <KeyboardScrollView style={shared.screen} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
      {!isSuperAdmin ? (
        <Text>Sign in as the super admin to manage admin accounts.</Text>
      ) : (
        <>
          <Text style={shared.heading}>{editing ? 'Edit admin credentials' : 'Add an admin'}</Text>
          <TextInput
            accessibilityLabel="Admin email address"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="Admin email address"
            style={shared.input}
            value={email}
            onChangeText={setEmail}
            editable={!adding}
          />
          <TextInput
            accessibilityLabel="Admin password"
            autoCapitalize="none"
            autoComplete="new-password"
            secureTextEntry
            placeholder={editing ? 'New password (optional)' : 'Password'}
            style={shared.input}
            value={password}
            onChangeText={setPassword}
            editable={!adding}
            maxLength={72}
          />
          <Text>{editing ? 'Leave the password blank to keep it. New passwords need at least 12 characters.' : 'Use at least 12 characters for the password.'}</Text>
          <Button title={editing ? 'Save credentials' : 'Add admin'} loading={adding} disabled={!canSave || loading} onPress={saveAccount} />
          {editing ? <Button title="Cancel edit" variant="ghost" disabled={adding} onPress={() => selectAccount(null)} /> : null}
          {error ? <Text style={shared.fieldError} accessibilityLiveRegion="polite">{error}</Text> : null}
          {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
          <Text style={shared.heading}>Additional admins</Text>
          {accounts.map((account) => (
            <View key={account} style={[shared.rowBetween, shared.gapMd]}>
              <Text style={{ flex: 1 }}>{account}</Text>
              <Button title="Edit" variant="soft" disabled={adding} onPress={() => selectAccount(account)} />
            </View>
          ))}
          {!loading && !error && !accounts.length ? <Text>No additional admins yet.</Text> : null}
        </>
      )}
    </KeyboardScrollView>
  );
}
