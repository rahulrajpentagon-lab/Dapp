import { appErrorMessage } from '../utils/appFailure';
import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { requestAdminPasswordLink } from '../api/admin';
import { Brand } from '../components/Brand';
import { Button } from '../components/Button';
import { KeyboardScreen } from '../components/KeyboardScreen';
import { Surface } from '../components/Surface';
import { useAdmin } from '../context/AdminContext';
import { goToAppHomeUrl } from '../navigation/adminPath';
import type { AuthStackParamList } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AuthStackParamList, 'AdminLogin'>;

export function AdminLoginScreen({ navigation }: Props) {
  const { login } = useAdmin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);
  const canSubmit = email.trim().includes('@') && (resetting || password.length > 0);

  async function submit() {
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (resetting) {
        const result = await requestAdminPasswordLink(email.trim());
        setNotice(result.message);
      } else {
        await login(email.trim(), password);
      }
    } catch (error) {
      setError(appErrorMessage(error, 'Could not complete the request.'));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function toggleReset() {
    setResetting(!resetting);
    setPassword('');
    setError('');
    setNotice('');
  }

  return (
    <KeyboardScreen style={shared.screen} contentContainerStyle={styles.scroll}>
      <Brand style={styles.brand} />
      <Surface>
        <View style={shared.gapMd}>
          <Text accessibilityRole="header" style={shared.heading}>{resetting ? 'Set or reset password' : 'Admin login'}</Text>
          <Text style={shared.label}>Admin email</Text>
          <TextInput
            accessibilityLabel="Admin email"
            style={shared.input}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            editable={!busy}
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={resetting ? submit : undefined}
          />
          {!resetting ? (
            <>
              <Text style={shared.label}>Password</Text>
              <TextInput
                accessibilityLabel="Password"
                style={shared.input}
                autoCapitalize="none"
                autoComplete="current-password"
                secureTextEntry
                editable={!busy}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={submit}
              />
            </>
          ) : null}
          {error ? <Text style={shared.fieldError} accessibilityLiveRegion="polite">{error}</Text> : null}
          {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
          <Button title={resetting ? 'Send setup link' : 'Sign in'} loading={busy} disabled={!canSubmit} onPress={submit} />
          <Button title={resetting ? 'Back to admin login' : 'Set or reset password'} variant="ghost" disabled={busy} onPress={toggleReset} />
          {!resetting ? (
            <Button title="Back to site" variant="ghost" disabled={busy} onPress={() => {
              if (Platform.OS === 'web') goToAppHomeUrl();
              else if (navigation.canGoBack()) navigation.goBack();
            }} />
          ) : null}
        </View>
      </Surface>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.bg,
  },
  brand: { marginBottom: spacing.lg },
});
