import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { AgoraJoinInfo, CallKind } from '../api/calls';
import { canUseNativeAgora } from '../utils/runtime';
import { loadNativeAgora } from '../utils/loadNativeAgora';

type Options = {
  active: boolean;
  kind: CallKind;
  join: AgoraJoinInfo | null;
  muted: boolean;
  cameraOn: boolean;
  onError?: (message: string) => void;
  onRemoteEnded?: () => void;
  onRemoteMedia?: (hasRemote: boolean) => void;
  onJoined?: () => void;
};

type NativeEngine = {
  initialize: (cfg: { appId: string }) => number;
  setChannelProfile: (profile: number) => number;
  setClientRole: (role: number) => number;
  enableAudio: () => number;
  enableVideo: () => number;
  disableVideo: () => number;
  startPreview: () => number;
  stopPreview: () => number;
  joinChannel: (
    token: string,
    channel: string,
    uid: number,
    options: {
      clientRoleType: number;
      publishCameraTrack: boolean;
      publishMicrophoneTrack: boolean;
      autoSubscribeVideo: boolean;
      autoSubscribeAudio: boolean;
    },
  ) => number;
  leaveChannel: () => number;
  muteLocalAudioStream: (mute: boolean) => number;
  muteLocalVideoStream: (mute: boolean) => number;
  enableLocalVideo: (enabled: boolean) => number;
  switchCamera?: () => number;
  setEnableSpeakerphone?: (enabled: boolean) => number;
  setDefaultAudioRouteToSpeakerphone?: (defaultToSpeaker: boolean) => number;
  adjustPlaybackSignalVolume?: (volume: number) => number;
  adjustRecordingSignalVolume?: (volume: number) => number;
  release: () => void;
  registerEventHandler: (handler: Record<string, unknown>) => void;
  unregisterEventHandler: (handler: Record<string, unknown>) => void;
};

type AgoraModule = {
  createAgoraRtcEngine: () => NativeEngine;
  ChannelProfileType: { ChannelProfileCommunication: number };
  ClientRoleType: { ClientRoleBroadcaster: number };
};

/** One native engine for the whole app — create/release every call triggers "cannot create agora engine". */
let sharedEngine: NativeEngine | null = null;
let sharedAppId: string | null = null;
let sharedHandler: Record<string, unknown> | null = null;
let sharedSessionOwner: symbol | null = null;

function loadAgora(): AgoraModule | null {
  return loadNativeAgora() as AgoraModule | null;
}

function ensureEngine(appId: string): NativeEngine {
  const Agora = loadAgora();
  if (!Agora) {
    throw new Error(
      'Voice/video needs a development build (not Expo Go). Run: npx expo run:android',
    );
  }

  // Reuse the initialized singleton. Creating another wrapper and returning it
  // without initialize() made every call after the first join a blank screen.
  if (sharedEngine && sharedAppId === appId) return sharedEngine;

  if (sharedEngine) {
    try {
      sharedEngine.unregisterEventHandler(sharedHandler || {});
      sharedEngine.leaveChannel();
      sharedEngine.release();
    } catch {
      /* stale engine; create a fresh one below */
    }
    sharedEngine = null;
    sharedHandler = null;
    sharedAppId = null;
  }

  const engine = Agora.createAgoraRtcEngine();
  sharedEngine = engine;

  // If a previous session released the singleton, re-initialize once.
  const code = engine.initialize({ appId });
  // 0 = OK. -17 / ERR_ALREADY_INITIALIZED means engine is already live — reuse it.
  if (code !== 0 && code !== -17) {
    // Stale released state — try one recover cycle.
    try {
      engine.release();
    } catch {
      /* ignore */
    }
    sharedAppId = null;
    const again = Agora.createAgoraRtcEngine();
    sharedEngine = again;
    const retry = again.initialize({ appId });
    if (retry !== 0 && retry !== -17) {
      throw new Error(`Cannot start call media (Agora ${retry}). Close the app and try again.`);
    }
    sharedAppId = appId;
    return again;
  }

  sharedAppId = appId;
  return engine;
}

function leaveOnly(engine: NativeEngine | null) {
  if (!engine) return;
  try {
    engine.stopPreview();
  } catch {
    /* ignore */
  }
  try {
    engine.leaveChannel();
  } catch {
    /* ignore */
  }
}

/**
 * Native Agora RTC (react-native-agora). Requires a development / production build —
 * not available inside Expo Go.
 */
export function useAgoraNativeCall({
  active,
  kind,
  join,
  muted,
  cameraOn,
  onError,
  onRemoteEnded,
  onRemoteMedia,
  onJoined,
}: Options) {
  const engineRef = useRef<NativeEngine | null>(null);
  const sessionRef = useRef(0);
  const ownerRef = useRef<symbol | null>(null);
  const remoteUidRef = useRef<number | null>(null);
  const [remoteUid, setRemoteUid] = useState<number | null>(null);
  const [remoteVideoReady, setRemoteVideoReady] = useState(false);
  const [joined, setJoined] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [available, setAvailable] = useState(canUseNativeAgora());

  const onErrorRef = useRef(onError);
  const onRemoteEndedRef = useRef(onRemoteEnded);
  const onRemoteMediaRef = useRef(onRemoteMedia);
  const onJoinedRef = useRef(onJoined);
  onErrorRef.current = onError;
  onRemoteEndedRef.current = onRemoteEnded;
  onRemoteMediaRef.current = onRemoteMedia;
  onJoinedRef.current = onJoined;

  useEffect(() => {
    if (canUseNativeAgora()) return;
    setAvailable(false);
    // Expo Go uses AgoraCallWebView instead — do not surface a blocking error here.
  }, []);

  const detachHandler = useCallback(() => {
    const engine = engineRef.current || sharedEngine;
    if (engine && sharedHandler) {
      try {
        engine.unregisterEventHandler(sharedHandler);
      } catch {
        /* ignore */
      }
    }
    sharedHandler = null;
  }, []);

  /** Hang up media without destroying the singleton engine. */
  const stopAll = useCallback(() => {
    const owner = ownerRef.current;
    // A previous Call screen can unmount after a newer call has already taken
    // ownership of the app-wide Agora engine. Never let that cleanup end the
    // newer call.
    if (!owner || sharedSessionOwner !== owner) return;
    sessionRef.current += 1;
    detachHandler();
    leaveOnly(engineRef.current || sharedEngine);
    sharedSessionOwner = null;
    ownerRef.current = null;
    engineRef.current = null;
    remoteUidRef.current = null;
    setRemoteUid(null);
    setRemoteVideoReady(false);
    setJoined(false);
    setEngineReady(false);
    onRemoteMediaRef.current?.(false);
  }, [detachHandler]);

  useEffect(() => {
    if (Platform.OS === 'web' || !canUseNativeAgora()) {
      setAvailable(false);
      return;
    }
    if (!active || !join?.appId || !join.channel || !join.token) {
      return;
    }

    let cancelled = false;
    const session = ++sessionRef.current;
    const owner = Symbol('agora-call-session');
    const replacingSession = sharedSessionOwner !== null;
    ownerRef.current = owner;
    sharedSessionOwner = owner;
    const Agora = loadAgora();
    if (!Agora) {
      setAvailable(false);
      onErrorRef.current?.(
        'Voice/video needs a development build (not Expo Go). Run: npx expo run:android',
      );
      return;
    }

    const run = async () => {
      try {
        // Soft leave previous channel only — never release() here.
        detachHandler();
        if (replacingSession) {
          leaveOnly(sharedEngine);
          await new Promise((r) => setTimeout(r, 120));
        }
        if (cancelled || session !== sessionRef.current || sharedSessionOwner !== owner) return;

        const engine = ensureEngine(join.appId);
        if (cancelled || session !== sessionRef.current || sharedSessionOwner !== owner) return;
        engineRef.current = engine;

        engine.setChannelProfile(Agora.ChannelProfileType.ChannelProfileCommunication);
        engine.setClientRole(Agora.ClientRoleType.ClientRoleBroadcaster);
        engine.enableAudio();
        try {
          engine.setDefaultAudioRouteToSpeakerphone?.(true);
          engine.setEnableSpeakerphone?.(true);
          engine.adjustPlaybackSignalVolume?.(100);
          engine.adjustRecordingSignalVolume?.(100);
        } catch {
          /* older SDK builds */
        }

        if (kind === 'video') {
          const videoCode = engine.enableVideo();
          if (videoCode < 0) throw new Error(`Could not enable call video (${videoCode}).`);
          engine.enableLocalVideo(cameraOn);
          if (cameraOn) engine.startPreview();
        } else {
          engine.disableVideo();
        }

        const handler: Record<string, unknown> = {
          onJoinChannelSuccess: () => {
            if (session !== sessionRef.current || sharedSessionOwner !== owner) return;
            try {
              engine.setEnableSpeakerphone?.(true);
            } catch {
              /* ignore */
            }
            setJoined(true);
            onJoinedRef.current?.();
          },
          onUserJoined: (_conn: unknown, uid: number) => {
            if (session !== sessionRef.current || sharedSessionOwner !== owner) return;
            if (remoteUidRef.current === uid) return;
            remoteUidRef.current = uid;
            setRemoteUid(uid);
            setRemoteVideoReady(false);
            onRemoteMediaRef.current?.(true);
          },
          onFirstRemoteVideoFrame: (_conn: unknown, uid: number) => {
            if (session !== sessionRef.current || sharedSessionOwner !== owner) return;
            if (remoteUidRef.current !== uid) {
              remoteUidRef.current = uid;
              setRemoteUid(uid);
              onRemoteMediaRef.current?.(true);
            }
            setRemoteVideoReady(true);
          },
          onUserOffline: (_conn: unknown, uid: number) => {
            if (session !== sessionRef.current || sharedSessionOwner !== owner) return;
            if (remoteUidRef.current === uid) {
              remoteUidRef.current = null;
              setRemoteUid(null);
              setRemoteVideoReady(false);
              onRemoteMediaRef.current?.(false);
              onRemoteEndedRef.current?.();
            }
          },
          onError: (err: number, msg: string) => {
            if (session !== sessionRef.current || sharedSessionOwner !== owner) return;
            // -17 already initialized / benign join races — ignore.
            if (err === -17 || err === 0) return;
            const text = msg || `Call media error (${err})`;
            if (/cannot create|create.*engine/i.test(text)) {
              onErrorRef.current?.(
                'Call media restarted. Hang up and dial again if sound/video stays off.',
              );
              return;
            }
            onErrorRef.current?.(text);
          },
        };
        sharedHandler = handler;
        engine.registerEventHandler(handler);

        const joinCode = engine.joinChannel(join.token, join.channel, join.uid, {
          clientRoleType: Agora.ClientRoleType.ClientRoleBroadcaster,
          publishCameraTrack: kind === 'video',
          publishMicrophoneTrack: true,
          autoSubscribeVideo: kind === 'video',
          autoSubscribeAudio: true,
        });
        if (joinCode !== 0 && joinCode !== -17) {
          throw new Error(`Could not join call channel (${joinCode}). Try again.`);
        }
        setAvailable(true);
        setEngineReady(true);
      } catch (e) {
        if (cancelled || session !== sessionRef.current || sharedSessionOwner !== owner) return;
        setAvailable(false);
        const msg =
          e instanceof Error
            ? e.message
            : 'Agora native module missing. Rebuild the app with a development build.';
        onErrorRef.current?.(
          /cannot find|native module|Expo Go|cannot create/i.test(msg)
            ? /cannot create/i.test(msg)
              ? 'Call media busy. Hang up, wait 2 seconds, then dial again.'
              : 'Voice/video needs a development build (not Expo Go). Run: npx expo run:android'
            : msg,
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
      // Soft leave on remount — keep singleton alive so the next mount can rejoin.
      if (session === sessionRef.current) {
        if (sharedSessionOwner !== owner) return;
        detachHandler();
        leaveOnly(engineRef.current || sharedEngine);
        sharedSessionOwner = null;
        ownerRef.current = null;
        engineRef.current = null;
        remoteUidRef.current = null;
        setRemoteUid(null);
        setRemoteVideoReady(false);
        setJoined(false);
        setEngineReady(false);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, join?.appId, join?.channel, join?.uid, join?.token, kind]);

  useEffect(() => {
    const engine = engineRef.current || sharedEngine;
    if (!engine || !joined) return;
    try {
      engine.muteLocalAudioStream(muted);
    } catch {
      /* ignore */
    }
  }, [muted, joined]);

  useEffect(() => {
    const engine = engineRef.current || sharedEngine;
    if (!engine || !joined || kind !== 'video') return;
    try {
      engine.muteLocalVideoStream(!cameraOn);
      engine.enableLocalVideo(cameraOn);
    } catch {
      /* ignore */
    }
  }, [cameraOn, joined, kind]);

  useEffect(() => {
    if (!active) stopAll();
  }, [active, stopAll]);

  const switchCamera = useCallback(() => {
    const engine = engineRef.current || sharedEngine;
    if (!engine || kind !== 'video') return false;
    try {
      if (typeof engine.switchCamera === 'function') {
        const code = engine.switchCamera();
        return code === 0 || code === undefined;
      }
    } catch {
      return false;
    }
    return false;
  }, [kind]);

  return { stopAll, remoteUid, remoteVideoReady, joined, available, engineReady, switchCamera };
}
