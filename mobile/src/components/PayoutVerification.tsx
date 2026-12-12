import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Camera, CameraView } from 'expo-camera';
import { startWithdrawalVerification, type WithdrawalChallenge } from '../api/earnings';
import { startGenderVerificationChallenge } from '../api/genderVerification';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { appErrorMessage } from '../utils/appFailure';
import { Button } from './Button';
import { colors, shared, spacing } from '../theme/styles';

type Props = {
  onClose: () => void;
  onRecorded: (challenge: WithdrawalChallenge, uri: string) => void;
  purpose?: 'admin' | 'withdrawal';
  title?: string;
  description?: string;
  closeLabel?: string;
};
const duration = 5000;
const recordingDisclosure = 'Authorized staff review your audio and video only to verify identity, gender eligibility, and authenticity. '
  + 'Unconfirmed eligibility or suspected fraud may lead to rejection or another check. '
  + 'We keep recordings private and never use them for advertising. '
  + 'By continuing, you consent to recording and review under our Privacy Policy.';

export function PayoutVerification({
  onClose,
  onRecorded,
  purpose = 'withdrawal',
  title,
  description,
  closeLabel,
}: Props) {
  const bottom = useSystemBottomInset();
  const camera = useRef<CameraView>(null);
  const [attempt, setAttempt] = useState(0);
  const [cameraAllowed, setCameraAllowed] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'ready' | 'reading' | 'finishing'>('ready');
  const [number, setNumber] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [previewVisibility, setPreviewVisibility] = useState(0);
  const callback = useRef(onRecorded);
  callback.current = onRecorded;

  useEffect(() => {
    let active = true;
    async function prepare() {
      try {
        let cameraPermission = await Camera.getCameraPermissionsAsync();
        if (!cameraPermission.granted && cameraPermission.canAskAgain) {
          cameraPermission = await Camera.requestCameraPermissionsAsync();
        }
        if (!active) return;
        let micPermission = await Camera.getMicrophonePermissionsAsync();
        if (!micPermission.granted && micPermission.canAskAgain) {
          micPermission = await Camera.requestMicrophonePermissionsAsync();
        }
        if (!active) return;
        if (!cameraPermission.granted || !micPermission.granted) {
          throw new Error('Allow camera and microphone access in Settings, then retry.');
        }
        setCameraAllowed(true);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not open the camera.');
      }
    }
    void prepare();
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!cameraReady || error) return;
    let active = true;
    let progressTimer: ReturnType<typeof setInterval> | undefined;
    let stopTimer: ReturnType<typeof setTimeout> | undefined;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;

    async function record() {
      try {
        const challenge = purpose === 'admin'
          ? await startGenderVerificationChallenge('admin')
          : await startWithdrawalVerification();
        if (!active) return;
        setPreviewVisibility((challenge.cameraPreviewVisibility ?? 0) / 100);
        for (let count = 2; active && count > 0; count -= 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        const recorder = camera.current;
        if (!active || !recorder) return;
        setPhase('reading');
        setNumber(challenge.digits[0]);
        const started = Date.now();
        progressTimer = setInterval(() => {
          const elapsed = Math.min(duration, Date.now() - started);
          setProgress(elapsed / duration);
          setNumber(challenge.digits[Math.min(2, Math.floor(elapsed * 3 / duration))]);
        }, 70);
        const recording = recorder.recordAsync({ maxDuration: duration / 1000 });
        stopTimer = setTimeout(() => {
          clearInterval(progressTimer);
          setProgress(1);
          setNumber(null);
          setPhase('finishing');
          recorder.stopRecording();
        }, duration);
        const video = await Promise.race([
          recording,
          new Promise<never>((_, reject) => {
            finishTimer = setTimeout(() => reject(new Error('Could not finish the recording. Try again.')), duration + 3000);
          }),
        ]);
        if (!active) return;
        if (!video?.uri || Date.now() - started < 4400) throw new Error('Recording ended early. Try again.');
        callback.current(challenge, video.uri);
      } catch (cause) {
        if (active) setError(appErrorMessage(cause, 'Could not submit the video.'));
      } finally {
        clearInterval(progressTimer);
        clearTimeout(stopTimer);
        clearTimeout(finishTimer);
      }
    }

    void record();
    return () => {
      active = false;
      clearInterval(progressTimer);
      clearTimeout(stopTimer);
      clearTimeout(finishTimer);
    };
  }, [cameraReady, attempt, error, purpose]);

  const retry = () => {
    setCameraReady(false);
    setCameraAllowed(false);
    setError('');
    setNumber(null);
    setProgress(0);
    setPreviewVisibility(0);
    setPhase('ready');
    setAttempt(value => value + 1);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView style={shared.screen} contentContainerStyle={[styles.screen, { paddingBottom: spacing.md + bottom }]}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={shared.heading}>
            {phase === 'finishing' && !error ? 'Finishing recording' : (title || 'Gender verification')}
          </Text>
          {phase !== 'finishing' && (
            <Text style={styles.instructions}>
              {description || 'Read the numbers aloud as they appear on the screen.'}
            </Text>
          )}
          <View style={styles.ring}>
            {cameraAllowed && !error && (
              <CameraView
                key={attempt}
                ref={camera}
                style={StyleSheet.absoluteFill}
                facing="front"
                mode="video"
                mute={false}
                videoQuality="480p"
                videoBitrate={900000}
                onCameraReady={() => setCameraReady(true)}
                onMountError={() => setError('Could not start the camera. Close any other app using it and retry.')}
              />
            )}
            <View pointerEvents="none" style={[styles.previewCover, { opacity: 1 - previewVisibility }]} />
            {number !== null && !error && <Text style={styles.number} accessibilityLiveRegion="polite">{number}</Text>}
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.floor(progress * 100)}%` }]} />
          </View>
          {error ? (
            <>
              <Text accessibilityLiveRegion="polite" style={shared.fieldError}>{error}</Text>
              <Button title="Retry verification" onPress={retry} />
            </>
          ) : phase === 'finishing' ? <ActivityIndicator color={colors.accentBright} /> :
            <Text accessibilityLiveRegion="polite" style={shared.help}>{phase === 'reading' ? 'Read loudly' : 'Ready to read'}</Text>}
          <Button title={closeLabel || (purpose === 'admin' ? 'Later' : 'Back to earnings')} variant="ghost" onPress={onClose} />
        </View>
        <Text style={styles.disclosure}>{recordingDisclosure}</Text>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  instructions: { color: colors.text, textAlign: 'center', fontSize: 16, maxWidth: 320 },
  disclosure: { color: colors.softText, fontSize: 9, lineHeight: 13, textAlign: 'center', maxWidth: 360 },
  ring: {
    width: 240, height: 240, borderWidth: 6, borderRadius: 120, overflow: 'hidden',
    backgroundColor: colors.elev, borderColor: '#50465a', alignItems: 'center', justifyContent: 'center',
  },
  previewCover: { ...StyleSheet.absoluteFill, backgroundColor: colors.elev },
  progressTrack: { width: 240, height: 6, borderRadius: 3, backgroundColor: colors.elev, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#157347' },
  number: {
    color: '#fff', fontSize: 82, fontWeight: '900', textShadowColor: '#000',
    textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8,
  },
});
