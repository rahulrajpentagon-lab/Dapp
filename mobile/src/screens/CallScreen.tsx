import { appErrorMessage, setAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  connectCall,
  endCallReliable,
  fetchAgoraToken,
  fetchCall,
  rateCall,
  startCall,
  type AgoraJoinInfo,
  type CallKind,
  type CallProvider,
} from '../api/calls';
import { ApiError } from '../api/client';
import { fetchProfile } from '../api/discover';
import { fetchEarnings } from '../api/earnings';
import { useAuth } from '../context/AuthContext';
import { useAppStats } from '../context/AppStatsContext';
import { InAppCallWebView } from '../components/InAppCallWebView';
import { useAgoraNativeCall } from '../hooks/useAgoraNativeCall';
import { useAgoraWebCall } from '../hooks/useAgoraWebCall';
import { useCallSecurity } from '../hooks/useCallSecurity';
import type { AppStackParamList } from '../navigation/types';
import type { ProfileCard } from '../types';
import { handleCoinError, maybeWarnLowCoins } from '../utils/coinAlerts';
import { canUseNativeAgora } from '../utils/runtime';
import { loadNativeAgora } from '../utils/loadNativeAgora';
import { profileImageSource } from '../utils/profilePhotos';
import { colors, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AppStackParamList, 'Call'>;
type Phase = 'dialing' | 'connected' | 'ended';

function formatDuration(total: number) {
  const m = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const s = Math.floor(total % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${s}`;
}

function hasUsableJoinInfo(value: AgoraJoinInfo | null | undefined): value is AgoraJoinInfo {
  return !!value?.appId && !!value.channel && !!value.token && Number(value.uid) > 0;
}

export function CallScreen(props: Props) {
  const { navigation } = props;
  const returned = useRef(false);
  const returnToOrigin = useCallback(() => {
    if (returned.current || !navigation.isFocused()) return;
    returned.current = true;
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('Tabs', { screen: 'Home' });
    }
  }, [navigation]);
  const isWeb = Platform.OS === 'web';
  if (!Number.isFinite(props.route.params.profileId) || props.route.params.profileId <= 0) {
    return (
      <View style={styles.invalidCall}>
        <Ionicons name="alert-circle-outline" size={42} color={colors.accentBright} />
        <Text style={styles.invalidCallTitle}>Call could not start</Text>
        <Text style={styles.invalidCallBody}>The member details for this call are unavailable. Return to Ixoya and try again.</Text>
        <Pressable style={styles.invalidCallButton} onPress={returnToOrigin}>
          <Text style={styles.invalidCallButtonText}>Back to Ixoya</Text>
        </Pressable>
      </View>
    );
  }
  // Expo Go / no native Agora → stay in-app via secure Call WebView (no Chrome).
  if (!isWeb && !canUseNativeAgora()) {
    const { route } = props;
    const { kind, profileId, profileName, callId, role } = route.params;
    return (
      <InAppCallWebView
        kind={kind === 'video' ? 'video' : 'audio'}
        profileId={profileId}
        profileName={profileName}
        callId={callId ?? null}
        outgoing={role === 'caller' && !!callId}
        onClose={returnToOrigin}
      />
    );
  }

  return <NativeOrWebCallScreen {...props} returnToOrigin={returnToOrigin} />;
}

function NativeOrWebCallScreen({ route, navigation, returnToOrigin }: Props & { returnToOrigin: () => void }) {
  const { kind, profileId, profileName, callId: existingCallId, role, initialAgora } = route.params;
  const outgoingId = role === 'caller' ? existingCallId ?? null : null;
  const { user, setUser } = useAuth();
  const { todayEarningsInr, refreshStats } = useAppStats();
  const isWoman = user?.gender === 'Woman';
  const [earnPerSecond, setEarnPerSecond] = useState(0);
  const earnBaseRef = useRef(0);
  const todayEarningsRef = useRef(todayEarningsInr);
  todayEarningsRef.current = todayEarningsInr;
  const insets = useSafeAreaInsets();
  const isVideo = kind === 'video';
  const isCallee = !!existingCallId && role !== 'caller';
  const isWeb = Platform.OS === 'web';

  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [profile, setProfile] = useState<ProfileCard | null>(null);
  const [phase, setPhase] = useState<Phase>('dialing');
  const [callId, setCallId] = useState<number | null>(existingCallId ?? null);
  const [ratePrompt, setRatePrompt] = useState<{ callId: number; name: string } | null>(null);
  const [rateStars, setRateStars] = useState(0);
  const [rateBusy, setRateBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(isVideo);
  const [error, setError] = useState('');
  const [needAudioTap, setNeedAudioTap] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [mediaReady, setMediaReady] = useState(false);
  const [askingMedia, setAskingMedia] = useState(false);
  const [provider, setProvider] = useState<CallProvider>('agora');
  const [agoraJoin, setAgoraJoin] = useState<AgoraJoinInfo | null>(null);
  const [hasRemoteMedia, setHasRemoteMedia] = useState(false);

  const ending = useRef(false);
  const hangUpStarted = useRef(false);
  const phaseRef = useRef<Phase>('dialing');
  const secondsRef = useRef(0);
  const callIdRef = useRef<number | null>(existingCallId ?? null);
  const mediaBusyRef = useRef(false);
  const autoMediaRequested = useRef(false);

  phaseRef.current = phase;
  secondsRef.current = seconds;
  callIdRef.current = callId;

  const callLive = phase === 'dialing' || phase === 'connected';
  const videoLive = isVideo && phase === 'connected';
  const usingAgora = provider === 'agora';
  useCallSecurity(callLive);

  const leaveLocal = useCallback(
    (message?: string, shouldReturn = false) => {
      if (ending.current) return;
      ending.current = true;
      if (message) setError(message);
      setPhase('ended');
      // Keep setup failures on the call surface so the user can see the error
      // and the hang-up controls instead of being returned to a blank prior tab.
      if (shouldReturn) returnToOrigin();
    },
    [returnToOrigin],
  );

  const hangUp = useCallback(
    async (status: 'ended' | 'missed' = 'ended', opts?: { quiet?: boolean }) => {
      // Setup failure marks the screen ended to stop polling, but the user must
      // still be able to press End and close the call cleanly.
      if (hangUpStarted.current || (ending.current && phaseRef.current !== 'ended')) return;
      hangUpStarted.current = true;
      ending.current = true;
      const currentPhase = phaseRef.current;
      const duration = currentPhase === 'connected' ? secondsRef.current : 0;
      const id = callIdRef.current;
      const finalStatus = currentPhase === 'connected' ? status : 'missed';
      const peerName = profile?.name || profileName || 'Member';

      // Tell the server first (fire-and-retry) so the peer leaves quickly, then leave UI.
      const endPromise =
        id && !opts?.quiet
          ? endCallReliable(id, {
              durationSeconds: duration,
              status: finalStatus,
            })
          : null;

      setPhase('ended');

      if (endPromise) {
        try {
          const res = await endPromise;
          if (typeof res.balance === 'number' && user?.gender === 'Man') {
            setUser({ ...user, coins: res.balance });
            maybeWarnLowCoins(!!res.lowCoins, navigation, res.balance);
          }
        } catch {
          /* ignore — peer may still see end via Agora / later poll */
        }
      }

      // After a real connected call, ask for a rating before leaving.
      if (id && finalStatus === 'ended' && duration > 0) {
        setRatePrompt({ callId: id, name: peerName });
        return;
      }
      returnToOrigin();
    },
    [navigation, profile?.name, profileName, returnToOrigin, setUser, user],
  );

  const onRemoteEnded = useCallback(() => {
    void hangUp('ended');
  }, [hangUp]);

  const stopWebMedia = useCallback(() => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setLocalStream(null);
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }, []);

  const allowMedia = useCallback(async () => {
    if (mediaReady || mediaBusyRef.current) return mediaReady;
    mediaBusyRef.current = true;
    setAskingMedia(true);
    setError('');
    try {
      if (isWeb) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: isVideo,
        });
        mediaStreamRef.current = stream;
        setLocalStream(stream);
        setMediaReady(true);
        if (isVideo && localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.muted = true;
          void localVideoRef.current.play().catch(() => undefined);
        }
        return true;
      }

      if (!micPerm?.granted) {
        const res = await requestMicPerm();
        if (!res.granted) {
          setError('Microphone permission is required for calls.');
          return false;
        }
      }
      if (isVideo && !camPerm?.granted) {
        const res = await requestCamPerm();
        if (!res.granted) {
          setError('Camera permission is required for video calls.');
          return false;
        }
      }
      setMediaReady(true);
      return true;
    } catch {
      setError('Microphone/camera permission is required for calls.');
      return false;
    } finally {
      mediaBusyRef.current = false;
      setAskingMedia(false);
    }
  }, [
    camPerm?.granted,
    isVideo,
    isWeb,
    mediaReady,
    micPerm?.granted,
    requestCamPerm,
    requestMicPerm,
  ]);

  // Auto-request media once when the call is live.
  useEffect(() => {
    if (!callLive || mediaReady || autoMediaRequested.current) return;
    autoMediaRequested.current = true;
    void allowMedia();
  }, [allowMedia, callLive, mediaReady]);

  const nativeAgoraOk = canUseNativeAgora();
  const mediaGate = mediaReady && !!agoraJoin && callLive;
  const nativeAgoraActive = usingAgora && mediaGate && nativeAgoraOk;
  const webAgoraActive = usingAgora && mediaGate && isWeb;

  const onMediaError = useCallback(() => setAppFailure(true), []);

  const {
    stopAll: stopNativeAgora,
    remoteUid,
    remoteVideoReady: nativeRemoteVideoReady,
    joined: nativeJoined,
    engineReady: nativeEngineReady,
    switchCamera: switchNativeCamera,
  } = useAgoraNativeCall({
    active: nativeAgoraActive,
    kind: kind as CallKind,
    join: agoraJoin,
    muted,
    cameraOn: cameraOn && isVideo,
    onError: onMediaError,
    onRemoteEnded,
    onRemoteMedia: setHasRemoteMedia,
  });

  // Clear stale media errors once native Agora has joined.
  useEffect(() => {
    if (nativeJoined) {
      setError((prev) =>
        /cannot create|call media busy|call media restarted|development build|agora|Expo Go/i.test(
          prev,
        )
          ? ''
          : prev,
      );
    }
  }, [nativeJoined]);

  const {
    setLocalEnabled: setWebEnabled,
    stopAll: stopWebAgora,
    unlockAudio,
  } = useAgoraWebCall({
    active: webAgoraActive,
    kind: kind as CallKind,
    join: agoraJoin,
    localStream,
    localVideoRef,
    remoteAudioRef,
    remoteVideoRef,
    onError: onMediaError,
    onRemoteEnded,
    onNeedAudioUnlock: () => setNeedAudioTap(true),
    onRemoteMedia: setHasRemoteMedia,
  });

  const stopAll = useCallback(() => {
    stopNativeAgora();
    stopWebAgora();
    stopWebMedia();
  }, [stopNativeAgora, stopWebAgora, stopWebMedia]);

  useEffect(() => {
    if (phase !== 'ended') return;
    stopAll();
  }, [phase, stopAll]);

  useEffect(() => {
    if (!isWeb) return;
    void setWebEnabled({ audio: !muted, video: cameraOn && isVideo });
  }, [muted, cameraOn, isVideo, isWeb, setWebEnabled]);

  // Poll call status (answer / hangup). Never refresh Agora token mid-call.
  useEffect(() => {
    if (!callId || phase === 'ended') return;
    let alive = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      if (!alive || ending.current) return;
      void fetchCall(callId, { lite: true })
        .then((res) => {
          if (!alive || ending.current) return;
          const status = res.call.status;
          if (status === 'ended' || status === 'missed') {
            leaveLocal(status === 'missed' ? 'No answer.' : 'Call ended.', true);
            stopAll();
            return;
          }
          if (phaseRef.current === 'dialing' && status === 'connected' && !isCallee) {
            setPhase('connected');
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (alive && !ending.current) timeout = setTimeout(tick, 1500);
        });
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timeout);
    };
  }, [callId, phase, isCallee, leaveLocal, stopAll]);

  // Start or answer the call session.
  useEffect(() => {
    if (!profileId) return;
    let alive = true;
    let missTimer: ReturnType<typeof setTimeout> | null = null;
    ending.current = false;
    stopAll();
    stopWebMedia();
    setPhase('dialing');
    setCallId(existingCallId ?? null);
    setRatePrompt(null);
    setRateStars(0);
    setSeconds(0);
    setMuted(false);
    setCameraOn(isVideo);
    setError('');
    setNeedAudioTap(false);
    setMediaReady(false);
    setLocalStream(null);
    setHasRemoteMedia(false);
    setAgoraJoin(null);
    setProvider('agora');

    void fetchProfile(profileId).then(({ profile }) => {
      if (alive) setProfile(profile);
    }).catch(() => undefined);

    void (async () => {
      try {
        if (outgoingId) {
          setCallId(outgoingId);
          try {
            const token = hasUsableJoinInfo(initialAgora)
              ? { provider: 'agora' as const, agora: initialAgora }
              : await fetchAgoraToken(outgoingId);
            if (!alive || ending.current) return;
            const nextProvider = token.provider || 'agora';
            if (nextProvider !== 'agora' || !hasUsableJoinInfo(token.agora)) {
              throw new Error('The call service did not provide valid audio/video media. Please retry.');
            }
            setProvider(nextProvider);
            setAgoraJoin(token.agora);
          } catch (e) {
            if (!alive) return;
            await endCallReliable(outgoingId, { durationSeconds: 0, status: 'missed' }).catch(
              () => undefined,
            );
            leaveLocal(appErrorMessage(e, 'Could not join the call.'));
            return;
          }
          if (!alive || ending.current) return;
          setPhase('dialing');
          missTimer = setTimeout(() => {
            if (!alive || ending.current) return;
            if (phaseRef.current === 'dialing') void hangUp('missed');
          }, 45000);
          return;
        }

        if (isCallee && existingCallId) {
          setCallId(existingCallId);
          try {
            const connected = await connectCall(existingCallId);
            if (!alive || ending.current) return;
            const nextProvider = connected.call.provider || connected.provider || 'agora';
            if (nextProvider !== 'agora' || !hasUsableJoinInfo(connected.call.agora)) {
              throw new Error('The call service did not provide valid audio/video media. Please retry.');
            }
            setProvider(nextProvider);
            setAgoraJoin(connected.call.agora);
          } catch (e) {
            if (!alive) return;
            // Man needs INR to answer/talk; woman can always answer.
            if (
              e instanceof ApiError &&
              handleCoinError(e, navigation, {
                action: kind === 'video' ? 'video' : 'call',
                profileId,
                profileName,
              })
            ) {
              setPhase('ended');
              return;
            }
            leaveLocal(appErrorMessage(e, 'This call is no longer available.'));
            return;
          }
          if (!alive || ending.current) return;
          setPhase('connected');
          return;
        }

        const started = await startCall(profileId, kind);
        const orphanId = started?.call?.id;
        if (!alive || ending.current) {
          // User already cut the call while start was in flight — hang up the orphan session.
          if (orphanId) {
            void endCallReliable(orphanId, { durationSeconds: 0, status: 'missed' }).catch(
              () => undefined,
            );
          }
          return;
        }
        const startedProvider = started.call.provider || started.provider || 'agora';
        if (startedProvider !== 'agora' || !hasUsableJoinInfo(started.call.agora)) {
          if (orphanId) {
            await endCallReliable(orphanId, { durationSeconds: 0, status: 'missed' }).catch(
              () => undefined,
            );
          }
          setError('The call service did not provide valid audio/video media. Please retry.');
          setPhase('ended');
          return;
        }
        setProvider(startedProvider);
        setAgoraJoin(started.call.agora);
        setCallId(started.call.id);
        setPhase('dialing');
        if (started.partnerNeedsCoins || started.call?.partnerNeedsCoins) {
          setError('Ringing… He may need money in his wallet to answer this call.');
        }

        missTimer = setTimeout(() => {
          if (!alive || ending.current) return;
          if (phaseRef.current === 'dialing') void hangUp('missed');
        }, 45000);
      } catch (e) {
        if (!alive) return;
        if (
          e instanceof ApiError &&
          handleCoinError(e, navigation, {
            action: kind === 'video' ? 'video' : 'call',
            profileId,
            profileName,
          })
        ) {
          setPhase('ended');
          // handleCoinError already opens TalkPay for this profile.
          return;
        }
        setError(appErrorMessage(e, 'Could not start call.'));
        setPhase('ended');
      }
    })();

    return () => {
      alive = false;
      if (missTimer) clearTimeout(missTimer);
      // Do NOT stopAll() here — React Strict Mode remounts this effect and would
      // tear down a live Agora session (silent mic / black video).
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, kind, existingCallId, outgoingId]);

  // Tear media down only when leaving the call screen for good.
  useEffect(() => {
    return () => {
      stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase !== 'connected') return;
    const t = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Women: one-time rate lookup + baseline when the call connects; no polling during the call.
  useEffect(() => {
    if (!isWoman || phase !== 'connected') return;
    earnBaseRef.current = Number(todayEarningsRef.current || 0);
    let alive = true;
    void fetchEarnings()
      .then((res) => {
        if (!alive) return;
        const rates = res.earnings?.earningRates;
        setEarnPerSecond(
          Number((isVideo ? rates?.videoOpenPerSecondInr : rates?.voicePerSecondInr) ?? 0) || 0,
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isWoman, isVideo, phase]);

  useEffect(() => {
    if (isWoman && phase === 'ended') void refreshStats();
  }, [isWoman, phase, refreshStats]);

  const liveEarnings = earnBaseRef.current + seconds * earnPerSecond;
  const liveEarningsLabel = `Today ₹${liveEarnings.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const showLiveEarnings = isWoman && phase === 'connected' && earnPerSecond > 0;

  const photo = profile?.photos?.[0];
  const title = profile?.name || profileName || 'Member';
  const statusLabel =
    phase === 'connected'
      ? formatDuration(seconds)
      : phase === 'dialing'
        ? isCallee
          ? 'Connecting…'
          : 'Ringing… waiting for answer'
        : 'Call ended';

  // Show local camera while ringing too — not only after answer.
  const showLocalPip = isVideo && mediaReady && callLive;
  const needsMediaAllow = callLive && !mediaReady;

  const nativeAgora = loadNativeAgora();
  const NativeRtcView = nativeAgora?.RtcSurfaceView;
  const VideoSourceCamera = nativeAgora?.VideoSourceType.VideoSourceCamera;

  return (
    <View style={styles.root}>
      {isWeb
        ? React.createElement('audio', {
            ref: (node: HTMLAudioElement | null) => {
              remoteAudioRef.current = node;
            },
            autoPlay: true,
            playsInline: true,
            style: { position: 'absolute', width: 1, height: 1, opacity: 0 },
          })
        : null}

      <View style={styles.stageBg} pointerEvents="none">
        {isWeb && isVideo ? (
          React.createElement('video', {
            ref: (node: HTMLVideoElement | null) => {
              remoteVideoRef.current = node;
            },
            playsInline: true,
            autoPlay: true,
            style: {
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: hasRemoteMedia || phase === 'connected' ? 1 : 0,
            },
          })
        ) : !isWeb && isVideo && NativeRtcView && remoteUid != null ? (
          <NativeRtcView style={StyleSheet.absoluteFill} canvas={{ uid: remoteUid }} />
        ) : (
          <>
            <Image source={profileImageSource(photo, profile?.gender)} style={styles.remotePhoto} blurRadius={videoLive ? 0 : 14} />
          </>
        )}
        {isVideo && videoLive && usingAgora &&
        (isWeb ? !hasRemoteMedia : !nativeRemoteVideoReady) ? (
          <View style={styles.videoWait}>
            <Ionicons name="videocam-outline" size={30} color="#fff" />
            <Text style={styles.videoWaitText}>Connecting video…</Text>
          </View>
        ) : null}
        {!videoLive ? <View style={styles.scrim} /> : null}
      </View>

      {/* WhatsApp-style local PiP — fixed top-right, never over End */}
      {isVideo ? (
        <View
          style={[
            styles.pip,
            { top: insets.top + 56 },
            !showLocalPip && styles.pipHidden,
          ]}
          pointerEvents="none"
        >
          {isWeb ? (
            React.createElement('video', {
              ref: (node: HTMLVideoElement | null) => {
                localVideoRef.current = node;
                if (node && mediaStreamRef.current) {
                  node.srcObject = mediaStreamRef.current;
                  void node.play().catch(() => undefined);
                }
              },
              muted: true,
              playsInline: true,
              autoPlay: true,
              style: {
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
                backgroundColor: '#120810',
              },
            })
          ) : NativeRtcView && nativeEngineReady && cameraOn ? (
            <NativeRtcView
              style={StyleSheet.absoluteFill}
              canvas={{ uid: 0, sourceType: VideoSourceCamera }}
              zOrderMediaOverlay
            />
          ) : !nativeAgoraOk && cameraOn && mediaReady ? (
            // Expo Go / no native Agora — still show the front camera preview.
            <CameraView style={StyleSheet.absoluteFill} facing="front" />
          ) : (
            <View style={styles.pipCamOff}>
              <Text style={styles.pipCamOffText}>Camera off</Text>
            </View>
          )}
          {!cameraOn ? (
            <View style={styles.pipCamOff}>
              <Text style={styles.pipCamOffText}>Camera off</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Top meta */}
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        {videoLive ? (
          <LinearGradient
            colors={['rgba(0,0,0,0.55)', 'transparent']}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ) : null}
        {videoLive ? (
          <>
            <Text style={styles.liveName}>{title}</Text>
            <Text style={styles.liveTimer}>{formatDuration(seconds)}</Text>
          </>
        ) : (
          <>
            <Text style={styles.kind}>
              {isVideo ? 'Video call' : 'Audio call'}
              {phase === 'dialing' ? ' · Ringing' : phase === 'connected' ? ' · Live' : ' · Ended'}
            </Text>
            <Text style={styles.name}>{title}</Text>
            <Text style={styles.timer}>{statusLabel}</Text>
          </>
        )}
        {showLiveEarnings ? (
          <Text style={styles.liveEarnings} accessibilityLiveRegion="polite">
            {liveEarningsLabel}
          </Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      {!videoLive ? (
        <View style={styles.center}>
          {phase === 'dialing' || (!isVideo && phase === 'connected') ? (
            <>
              <Image source={profileImageSource(photo, profile?.gender)} style={styles.centerAvatar} />
              {!isVideo && phase === 'connected' ? (
                <Text style={styles.audioHint}>{muted ? 'Microphone off' : 'Microphone on'}</Text>
              ) : null}
            </>
          ) : null}

          {needsMediaAllow ? (
            <Pressable style={styles.allowBtn} onPress={() => void allowMedia()} disabled={askingMedia}>
              <Text style={styles.allowBtnText}>
                {askingMedia
                  ? 'Waiting for permission…'
                  : isVideo
                    ? 'Allow mic & camera'
                    : 'Allow microphone'}
              </Text>
            </Pressable>
          ) : null}

          {phase === 'ended' && !ratePrompt ? (
            <View style={styles.callEndedCard}>
              <Ionicons name="call-outline" size={28} color={colors.accentBright} />
              <Text style={styles.callEndedTitle}>{error || 'Call ended'}</Text>
              <Pressable style={styles.callEndedButton} onPress={returnToOrigin}>
                <Text style={styles.callEndedButtonText}>Back to Ixoya</Text>
              </Pressable>
            </View>
          ) : null}

          {needAudioTap && hasRemoteMedia ? (
            <Pressable
              style={styles.allowBtn}
              onPress={() => {
                unlockAudio();
                setNeedAudioTap(false);
              }}
            >
              <Text style={styles.allowBtnText}>Tap to hear them</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}

      {/* Controls — End always above PiP / clear at bottom */}
      <LinearGradient
        colors={
          videoLive
            ? ['transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.78)']
            : ['transparent', 'transparent']
        }
        style={[styles.controlsWrap, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      >
        <View style={[styles.controls, videoLive && styles.controlsWa]}>
          <RoundBtn
            icon={muted ? 'mic-off' : 'mic'}
            label={muted ? 'Unmute' : 'Mute'}
            onPress={() => setMuted((v) => !v)}
            danger={muted}
          />
          {isVideo ? (
            <RoundBtn
              icon={cameraOn ? 'videocam' : 'videocam-off'}
              label={cameraOn ? 'Camera' : 'Cam off'}
              onPress={() => setCameraOn((v) => !v)}
              danger={!cameraOn}
            />
          ) : null}
          {isVideo && cameraOn ? (
            <RoundBtn
              icon="camera-reverse"
              label="Flip"
              onPress={() => {
                if (!switchNativeCamera()) {
                  setError('Could not switch camera on this device.');
                }
              }}
            />
          ) : null}
          <RoundBtn
            icon="call"
            label="End"
            onPress={() => void hangUp()}
            danger
            solid
            large={videoLive}
          />
        </View>
        {!videoLive ? (
          <Text style={styles.policy}>
            Screenshots and screen recording are blocked for privacy. Your mic
            {isVideo ? ' and camera' : ''} stay on this device.
          </Text>
        ) : null}
      </LinearGradient>

      {ratePrompt ? (
        <View style={styles.rateOverlay}>
          <View style={styles.rateCard}>
            <Text style={styles.rateTitle}>Rate {ratePrompt.name}</Text>
            <Text style={styles.rateSub}>How was your call?</Text>
            <View style={styles.rateStars}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setRateStars(n)}
                  hitSlop={6}
                  accessibilityLabel={`${n} stars`}
                >
                  <Ionicons
                    name={rateStars >= n ? 'star' : 'star-outline'}
                    size={34}
                    color="#f5c542"
                  />
                </Pressable>
              ))}
            </View>
            <View style={styles.rateActions}>
              <Pressable
                style={styles.rateSkip}
                disabled={rateBusy}
                onPress={() => {
                  setRatePrompt(null);
                  returnToOrigin();
                }}
              >
                <Text style={styles.rateSkipText}>Skip</Text>
              </Pressable>
              <Pressable
                style={[styles.rateSubmit, rateStars < 1 && styles.rateSubmitOff]}
                disabled={rateBusy || rateStars < 1}
                onPress={() => {
                  void (async () => {
                    setRateBusy(true);
                    try {
                      await rateCall(ratePrompt.callId, rateStars);
                    } catch {
                      /* ignore */
                    } finally {
                      setRateBusy(false);
                      setRatePrompt(null);
                      returnToOrigin();
                    }
                  })();
                }}
              >
                <Text style={styles.rateSubmitText}>
                  {rateBusy ? 'Saving…' : 'Submit'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function RoundBtn({
  icon,
  label,
  onPress,
  danger,
  solid,
  large,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label?: string;
  onPress: () => void;
  danger?: boolean;
  solid?: boolean;
  large?: boolean;
}) {
  const size = large ? 68 : 56;
  return (
    <Pressable
      onPress={onPress}
      style={styles.roundWrap}
      accessibilityLabel={label || icon}
      hitSlop={10}
    >
      <View
        style={[
          styles.round,
          { width: size, height: size, borderRadius: size / 2 },
          danger && !solid && styles.roundDanger,
          solid && styles.roundSolid,
        ]}
      >
        <Ionicons
          name={icon}
          size={large ? 28 : 22}
          color={danger && !solid ? '#1a0c14' : '#fff'}
          style={solid ? { transform: [{ rotate: '135deg' }] } : undefined}
        />
      </View>
      {label ? <Text style={styles.roundLabel}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0c070b' },
  invalidCall: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28, backgroundColor: '#0c070b' },
  invalidCallTitle: { color: '#fff', fontSize: 21, fontWeight: '800', textAlign: 'center' },
  invalidCallBody: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  invalidCallButton: { marginTop: 8, paddingHorizontal: 24, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  invalidCallButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  videoWait: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(12,7,11,0.78)' },
  videoWaitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  callEndedCard: { width: '100%', maxWidth: 340, alignItems: 'center', gap: 12, padding: 18, borderRadius: 20, backgroundColor: 'rgba(36,19,31,0.96)', borderWidth: 1, borderColor: colors.border },
  callEndedTitle: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  callEndedButton: { minHeight: 42, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  callEndedButtonText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  rateOverlay: {
      ...StyleSheet.absoluteFill,
    zIndex: 40,
    backgroundColor: 'rgba(8,4,12,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  rateCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    padding: 22,
    backgroundColor: '#24131f',
    borderWidth: 1,
    borderColor: 'rgba(255,180,205,0.22)',
    gap: 10,
  },
  rateTitle: { color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  rateSub: { color: colors.muted, textAlign: 'center', marginBottom: 4 },
  rateStars: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  rateActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  rateSkip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  rateSkipText: { color: colors.muted, fontWeight: '700' },
  rateSubmit: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#ff4b91',
  },
  rateSubmitOff: { opacity: 0.45 },
  rateSubmitText: { color: '#fff', fontWeight: '800' },
  stageBg: { ...StyleSheet.absoluteFill, backgroundColor: '#1a1018' },
  stageBgClear: { backgroundColor: 'transparent' },
  remotePhoto: { width: '100%', height: '100%', opacity: 0.55 },
  avatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2a1824',
  },
  avatarText: { color: colors.plumMid, fontSize: 48, fontWeight: '800' },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,6,12,0.4)',
  },
  pip: {
    position: 'absolute',
    right: 12,
    width: 108,
    height: 144,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: '#1a1016',
    zIndex: 5,
    elevation: 5,
  },
  pipHidden: { opacity: 0, width: 1, height: 1, right: 0, borderWidth: 0 },
  pipCamOff: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1016',
  },
  pipCamOffText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  top: {
    zIndex: 6,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: 4,
    minHeight: 72,
  },
  kind: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', fontSize: 13 },
  name: { color: '#fff', fontSize: 28, fontWeight: '800' },
  liveName: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 2 },
  },
  liveEarnings: {
    color: '#7ddeb0',
    fontWeight: '800',
    fontSize: 13,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  liveTimer: {
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '600',
    fontSize: 13,
    marginTop: 2,
  },
  timer: { color: '#7ddeb0', fontWeight: '800', fontSize: 16, marginTop: 4 },
  error: { color: '#ff8fab', marginTop: 8, textAlign: 'center', paddingHorizontal: 16 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 20,
  },
  centerAvatar: { width: 148, height: 148, borderRadius: 74 },
  audioHint: { color: 'rgba(255,255,255,0.7)', fontWeight: '700' },
  allowBtn: {
    marginTop: 8,
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 999,
    backgroundColor: '#ff4b91',
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowBtnText: { color: '#2a0a14', fontWeight: '800', fontSize: 15 },
  controlsWrap: {
    zIndex: 10,
    paddingTop: 28,
    paddingHorizontal: 16,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 22,
  },
  controlsWa: { gap: 28 },
  roundWrap: { alignItems: 'center', gap: 6, minWidth: 64 },
  round: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundDanger: { backgroundColor: 'rgba(255,255,255,0.92)' },
  roundSolid: { backgroundColor: '#e11d48' },
  roundLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700' },
  policy: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingTop: 12,
    lineHeight: 15,
  },
});
