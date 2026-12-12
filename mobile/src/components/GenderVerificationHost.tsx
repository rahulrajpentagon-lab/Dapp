import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, StyleSheet, Text, View } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import {
  fetchGenderVerificationPending,
  submitGenderVerification,
  type GenderVerificationPrompt,
} from '../api/genderVerification';
import type { AppStackParamList } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';
import { appErrorMessage } from '../utils/appFailure';
import { Button } from './Button';
import { PayoutVerification } from './PayoutVerification';

type NavRef = NavigationContainerRefWithCurrent<AppStackParamList>;

type Props = {
  navigationRef?: NavRef;
};

function currentRouteName(ref?: NavRef | null): string | null {
  try {
    if (!ref || typeof ref.isReady !== 'function' || !ref.isReady()) return null;
    return ref.getCurrentRoute()?.name ?? null;
  } catch {
    return null;
  }
}

function shouldDefer(routeName: string | null): boolean {
  return routeName === 'Call' || routeName === 'TalkPay';
}

/**
 * Opens the existing gender verification camera flow when an admin campaign
 * request is pending. Skips while the member is on a call or payment screen.
 */
export function GenderVerificationHost({ navigationRef }: Props) {
  const [prompt, setPrompt] = useState<GenderVerificationPrompt | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dismissed = useRef<Set<number>>(new Set());
  const checking = useRef(false);

  const load = useCallback(async () => {
    if (checking.current) return;
    if (shouldDefer(currentRouteName(navigationRef))) return;
    if (recording || showIntro) return;
    checking.current = true;
    try {
      const res = await fetchGenderVerificationPending();
      if (!res.shouldOpenVerification || !res.adminRequest) {
        setPrompt(null);
        return;
      }
      if (dismissed.current.has(res.adminRequest.requestId) && !res.adminRequest.mandatory) {
        return;
      }
      setPrompt(res.adminRequest);
      setShowIntro(true);
    } catch {
      /* keep current screen if API is unreachable */
    } finally {
      checking.current = false;
    }
  }, [navigationRef, recording, showIntro]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void load());
    const interval = setInterval(() => void load(), 45000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    const unsub = navigationRef && typeof navigationRef.addListener === 'function'
      ? navigationRef.addListener('state', () => {
          if (!shouldDefer(currentRouteName(navigationRef))) void load();
        })
      : undefined;
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
      sub.remove();
      unsub?.();
    };
  }, [load, navigationRef]);

  const closeIntro = () => {
    if (!prompt) return;
    if (!prompt.mandatory) {
      dismissed.current.add(prompt.requestId);
      setShowIntro(false);
      setPrompt(null);
      return;
    }
    setShowIntro(false);
    setRecording(true);
  };

  const startRecording = () => {
    setError('');
    setShowIntro(false);
    setRecording(true);
  };

  const onCloseRecording = () => {
    setRecording(false);
    if (prompt && !prompt.mandatory) {
      dismissed.current.add(prompt.requestId);
      setPrompt(null);
    } else if (prompt) {
      setShowIntro(true);
    }
  };

  const onRecorded = async (challenge: { challengeId: string; digits: number[] }, uri: string) => {
    setBusy(true);
    setError('');
    try {
      await submitGenderVerification(challenge, uri, 'admin');
      setRecording(false);
      setShowIntro(false);
      setPrompt(null);
      Alert.alert('Verification submitted', 'We will notify you after review.');
    } catch (cause) {
      setError(appErrorMessage(cause, 'Could not submit the verification video.'));
      setRecording(false);
      setShowIntro(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {showIntro && prompt ? (
        <Modal visible transparent animationType="fade" onRequestClose={closeIntro}>
          <View style={styles.overlay}>
            <View style={styles.sheet}>
              <Text accessibilityRole="header" style={shared.heading}>{prompt.title}</Text>
              <Text style={shared.help}>{prompt.description || 'Complete a short gender verification video.'}</Text>
              {prompt.sourceLabel ? <Text style={styles.source}>{prompt.sourceLabel}</Text> : null}
              {error ? <Text style={shared.fieldError}>{error}</Text> : null}
              <Button title={busy ? 'Please wait…' : 'Start verification'} onPress={startRecording} disabled={busy} />
              {!prompt.mandatory ? (
                <Button title="Later" variant="ghost" onPress={closeIntro} />
              ) : null}
              <Text style={styles.footer}>
                Camera and microphone are used only for this verification. Recordings stay private for authorised admin review.
              </Text>
            </View>
          </View>
        </Modal>
      ) : null}
      {recording && prompt ? (
        <PayoutVerification
          purpose="admin"
          title={prompt.title}
          description={prompt.description || 'Read the numbers aloud as they appear on the screen.'}
          closeLabel={prompt.mandatory ? 'Back' : 'Later'}
          onClose={onCloseRecording}
          onRecorded={(challenge, uri) => { void onRecorded(challenge, uri); }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#00000099',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.elev,
    borderRadius: 18,
    padding: spacing.lg,
    gap: spacing.md,
  },
  source: { color: colors.softText, fontSize: 12 },
  footer: { color: colors.softText, fontSize: 10, lineHeight: 14, textAlign: 'center' },
});
