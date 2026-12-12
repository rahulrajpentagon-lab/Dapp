import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';
import type { AgoraJoinInfo, CallKind } from '../api/calls';

type Options = {
  active: boolean;
  kind: CallKind;
  join: AgoraJoinInfo | null;
  localStream: MediaStream | null;
  localVideoRef?: RefObject<HTMLVideoElement | null>;
  remoteAudioRef?: RefObject<HTMLAudioElement | null>;
  remoteVideoRef?: RefObject<HTMLVideoElement | null>;
  onError?: (message: string) => void;
  onRemoteEnded?: () => void;
  onNeedAudioUnlock?: () => void;
  onRemoteMedia?: (hasRemote: boolean) => void;
};

/**
 * Web Agora RTC (agora-rtc-sdk-ng) — used when the Expo app runs on web.
 */
export function useAgoraWebCall({
  active,
  kind,
  join,
  localStream,
  localVideoRef,
  remoteAudioRef,
  remoteVideoRef,
  onError,
  onRemoteEnded,
  onNeedAudioUnlock,
  onRemoteMedia,
}: Options) {
  const clientRef = useRef<{ leave: () => Promise<void>; removeAllListeners: () => void } | null>(
    null,
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const localTracksRef = useRef<any[]>([]);
  const remoteAudioTrackRef = useRef<{ play: () => void; setVolume: (n: number) => void; getMediaStreamTrack: () => MediaStreamTrack } | null>(
    null,
  );
  const remoteVideoTrackRef = useRef<{ play: (el: HTMLVideoElement) => void } | null>(null);
  const sessionRef = useRef(0);
  const remoteUidRef = useRef<number | string | null>(null);
  const localStreamRef = useRef(localStream);
  localStreamRef.current = localStream;

  const onErrorRef = useRef(onError);
  const onRemoteEndedRef = useRef(onRemoteEnded);
  const onNeedAudioUnlockRef = useRef(onNeedAudioUnlock);
  const onRemoteMediaRef = useRef(onRemoteMedia);
  onErrorRef.current = onError;
  onRemoteEndedRef.current = onRemoteEnded;
  onNeedAudioUnlockRef.current = onNeedAudioUnlock;
  onRemoteMediaRef.current = onRemoteMedia;

  const closeLocalTracks = useCallback(async () => {
    const tracks = localTracksRef.current;
    localTracksRef.current = [];
    for (const t of tracks) {
      try {
        await t.close();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const teardown = useCallback(async () => {
    const client = clientRef.current;
    clientRef.current = null;
    remoteUidRef.current = null;
    remoteAudioTrackRef.current = null;
    remoteVideoTrackRef.current = null;
    await closeLocalTracks();
    if (remoteVideoRef?.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef?.current) {
      try {
        remoteAudioRef.current.pause();
      } catch {
        /* ignore */
      }
      remoteAudioRef.current.srcObject = null;
    }
    if (client) {
      try {
        client.removeAllListeners();
        await client.leave();
      } catch {
        /* ignore */
      }
    }
    onRemoteMediaRef.current?.(false);
  }, [closeLocalTracks, remoteAudioRef, remoteVideoRef]);

  const stopAll = useCallback(() => {
    sessionRef.current += 1;
    void teardown();
  }, [teardown]);

  const setLocalEnabled = useCallback(async (opts: { audio: boolean; video: boolean }) => {
    for (const t of localTracksRef.current) {
      try {
        if (t.trackMediaType === 'audio') await t.setEnabled(opts.audio);
        if (t.trackMediaType === 'video') await t.setEnabled(opts.video);
      } catch {
        /* ignore */
      }
    }
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = opts.audio;
    });
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = opts.video;
    });
  }, []);

  const unlockAudio = useCallback(() => {
    try {
      remoteAudioTrackRef.current?.setVolume(100);
      remoteAudioTrackRef.current?.play();
    } catch {
      /* ignore */
    }
    const el = remoteAudioRef?.current;
    if (el) {
      el.muted = false;
      void el.play().catch(() => onNeedAudioUnlockRef.current?.());
    }
  }, [remoteAudioRef]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!active || !join?.appId || !join.channel || !join.token || !localStream) return;

    const audioMst = localStream.getAudioTracks().find((t) => t.readyState === 'live');
    if (!audioMst) {
      onErrorRef.current?.('Microphone track is not live. Allow microphone again.');
      return;
    }

    let cancelled = false;
    const session = ++sessionRef.current;

    const run = async () => {
      try {
        await teardown();
        if (cancelled || session !== sessionRef.current) return;

        const AgoraRTC = (await import('agora-rtc-sdk-ng')).default;
        AgoraRTC.setLogLevel(4);

        localStream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        if (kind === 'video') {
          localStream.getVideoTracks().forEach((t) => {
            t.enabled = true;
          });
        }

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        clientRef.current = client;

        const attachRemote = async (user: { uid: number | string; audioTrack?: typeof remoteAudioTrackRef.current; videoTrack?: typeof remoteVideoTrackRef.current; hasAudio?: boolean; hasVideo?: boolean }, mediaType: 'audio' | 'video') => {
          await client.subscribe(user as never, mediaType);
          remoteUidRef.current = user.uid;
          if (mediaType === 'audio' && user.audioTrack) {
            remoteAudioTrackRef.current = user.audioTrack;
            try {
              user.audioTrack.setVolume(100);
              user.audioTrack.play();
            } catch {
              onNeedAudioUnlockRef.current?.();
            }
          }
          if (mediaType === 'video' && user.videoTrack && remoteVideoRef?.current) {
            remoteVideoTrackRef.current = user.videoTrack;
            user.videoTrack.play(remoteVideoRef.current);
          }
          onRemoteMediaRef.current?.(true);
        };

        client.on('user-published', (user, mediaType) => {
          if (mediaType !== 'audio' && mediaType !== 'video') return;
          void attachRemote(user as never, mediaType).catch(() => undefined);
        });
        client.on('user-left', (user) => {
          if (remoteUidRef.current != null && user.uid === remoteUidRef.current) {
            remoteUidRef.current = null;
            onRemoteMediaRef.current?.(false);
            onRemoteEndedRef.current?.();
          }
        });

        await client.join(join.appId, join.channel, join.token, join.uid);
        if (cancelled || session !== sessionRef.current) {
          await teardown();
          return;
        }

        for (const user of client.remoteUsers) {
          if (user.hasAudio) await attachRemote(user as never, 'audio').catch(() => undefined);
          if (user.hasVideo) await attachRemote(user as never, 'video').catch(() => undefined);
        }

        const mic = AgoraRTC.createCustomAudioTrack({ mediaStreamTrack: audioMst });
        await mic.setEnabled(true);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const published: any[] = [mic];
        localTracksRef.current = [mic];

        if (kind === 'video') {
          const videoMst = localStream.getVideoTracks().find((t) => t.readyState === 'live');
          if (videoMst) {
            const cam = AgoraRTC.createCustomVideoTrack({ mediaStreamTrack: videoMst });
            await cam.setEnabled(true);
            localTracksRef.current.push(cam);
            published.push(cam);
            const el = localVideoRef?.current;
            if (el) {
              el.srcObject = localStream;
              el.muted = true;
              void el.play().catch(() => undefined);
            }
          }
        }

        await client.publish(published);
      } catch (e) {
        if (cancelled || session !== sessionRef.current) return;
        const msg = e instanceof Error ? e.message : 'Could not start the Agora call.';
        if (!/abort|cancel/i.test(msg)) onErrorRef.current?.(msg);
        await teardown();
      }
    };

    void run();
    return () => {
      cancelled = true;
      if (session === sessionRef.current) void teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, join?.appId, join?.channel, join?.uid, kind, localStream]);

  useEffect(() => {
    if (!active) stopAll();
  }, [active, stopAll]);

  return { setLocalEnabled, stopAll, unlockAudio };
}
