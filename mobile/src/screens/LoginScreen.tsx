import { appErrorMessage } from '../utils/appFailure';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { requestOtp } from '../api/auth';
import { Brand } from '../components/Brand';
import { Button } from '../components/Button';
import { KeyboardScreen } from '../components/KeyboardScreen';
import { OtpInput } from '../components/OtpInput';
import { Surface } from '../components/Surface';
import { isAdminEmail } from '../config';
import { useAuth } from '../context/AuthContext';
import { openLegalDoc } from '../navigation/openLegal';
import type { AuthStackParamList, LegalDocParam } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';

const LOGIN_LEGAL: { label: string; doc: LegalDocParam }[] = [
  { label: 'About', doc: 'about' },
  { label: 'Terms', doc: 'terms' },
  { label: 'Privacy', doc: 'privacy' },
  { label: 'Support', doc: 'support' },
];

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { login } = useAuth();
  const [panel, setPanel] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const otpAutoTried = useRef('');
  const codeLength = 4;

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const sendCode = () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@')) {
      setError('Enter a valid email.');
      return;
    }
    if (Platform.OS === 'web' && isAdminEmail(trimmed)) {
      navigation.navigate('AdminLogin');
      return;
    }
    setError('');
    setPanel('otp');
    setResendIn(30);
    otpAutoTried.current = '';
    setOtp('');
    void (async () => {
      try {
        const result = await requestOtp(trimmed, 'login');
        if (result.mailed === false) {
          setResendIn(0);
          setError('Could not deliver the verification email. Please retry or contact support.');
        }
      } catch (cause) {
        setResendIn(0);
        setError(appErrorMessage(cause, 'Could not deliver the verification email.'));
      }
    })();
  };

  useEffect(() => {
    if (panel !== 'otp' || loading) return;
    if (otp.length !== codeLength) {
      otpAutoTried.current = '';
      return;
    }
    if (otpAutoTried.current === otp) return;
    otpAutoTried.current = otp;

    void (async () => {
      setError('');
      setLoading(true);
      try {
        const trimmed = email.trim().toLowerCase();
        await login(trimmed, otp);
      } catch (e) {
        setError(appErrorMessage(e, 'Verification failed.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [panel, otp, loading, email, login, codeLength]);

  return (
    <KeyboardScreen style={styles.page} contentContainerStyle={styles.scroll}>
      <Brand style={styles.brand} />
      <Surface auth>
        {panel === 'email' ? (
          <View>
            <Text style={styles.h1}>Sign in</Text>
            <Text style={styles.sub}>Enter your email to continue</Text>

            <Text style={shared.label}>Email</Text>
            <View style={styles.authInput}>
              <Ionicons
                name="mail-outline"
                size={18}
                color={colors.muted}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                placeholder="name@example.com"
                placeholderTextColor={colors.softText}
                value={email}
                onChangeText={setEmail}
                returnKeyType="go"
                onSubmitEditing={() => void sendCode()}
              />
            </View>
            {error ? <Text style={shared.fieldError}>{error}</Text> : null}

            <Button
              title="Continue"
              block
              loading={loading}
              onPress={sendCode}
              style={styles.mt}
            />

            {Platform.OS === 'web' ? (
              <Button title="Admin login" variant="ghost" onPress={() => navigation.navigate('AdminLogin')} />
            ) : null}
            <View style={styles.switch}>
              <Text style={styles.switchMuted}>New here?</Text>
              <Pressable onPress={() => navigation.navigate('Register')} hitSlop={8}>
                <Text style={styles.switchLink}>Create account</Text>
              </Pressable>
            </View>
            <View style={styles.legalRow}>
              {LOGIN_LEGAL.map((item, i) => (
                <React.Fragment key={item.doc}>
                  {i > 0 ? <Text style={styles.legalDot}>·</Text> : null}
                  <Pressable onPress={() => openLegalDoc(navigation, item.doc)} hitSlop={8}>
                    <Text style={styles.legalLink}>{item.label}</Text>
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          </View>
        ) : (
          <View>
            <Pressable
              onPress={() => {
                setPanel('email');
                setOtp('');
                setError('');
              }}
              style={styles.backRow}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={18} color={colors.plumMid} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>

            <Text style={styles.h1}>Enter code</Text>
            <Text style={styles.sub}>
              Sent to <Text style={styles.strong}>{email}</Text>
            </Text>

            <View style={styles.otpWrap}>
              <OtpInput value={otp} onChange={setOtp} length={codeLength} />
            </View>

            {loading ? (
              <Text style={styles.status}>Verifying…</Text>
            ) : null}
            {error ? <Text style={shared.fieldError}>{error}</Text> : null}

            <Pressable
              disabled={resendIn > 0 || loading}
              onPress={() => void sendCode()}
              style={styles.resendRow}
            >
              <Text style={[styles.resend, resendIn > 0 && styles.disabled]}>
                {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
              </Text>
            </Pressable>
          </View>
        )}
      </Surface>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    paddingVertical: spacing.xxl,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  brand: {
    marginBottom: spacing.lg,
    alignSelf: 'center',
  },
  h1: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 6,
    textAlign: 'center',
  },
  sub: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 22,
    textAlign: 'center',
  },
  authInput: {
    position: 'relative',
    justifyContent: 'center',
  },
  inputIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
  },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    color: colors.text,
    paddingVertical: 12,
    paddingLeft: 44,
    paddingRight: 14,
    fontSize: 16,
  },
  mt: {
    marginTop: 18,
  },
  switch: {
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  switchMuted: {
    color: colors.muted,
    fontSize: 14,
  },
  switchLink: {
    color: colors.plumMid,
    fontWeight: '800',
    fontSize: 14,
  },
  legalRow: {
    marginTop: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  legalLink: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '700',
  },
  legalDot: {
    color: colors.softText,
    fontSize: 12,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    marginBottom: 16,
  },
  backText: {
    color: colors.plumMid,
    fontWeight: '700',
    fontSize: 15,
  },
  otpWrap: {
    marginTop: 4,
    marginBottom: 8,
  },
  status: {
    marginTop: 12,
    textAlign: 'center',
    color: colors.plumMid,
    fontWeight: '700',
    fontSize: 14,
  },
  resendRow: {
    marginTop: 18,
    alignItems: 'center',
  },
  resend: {
    color: colors.plumMid,
    fontWeight: '700',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.45,
  },
  strong: {
    color: colors.heading,
    fontWeight: '700',
  },
});
