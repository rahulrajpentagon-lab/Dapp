import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { AgoraJoinInfo, CallKind } from '../api/calls';

type Props = {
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

function buildHtml(kind: CallKind) {
  const wantVideo = kind === 'video';
  // Secure-context page (paired with baseUrl https://localhost) so getUserMedia exists.
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy" content="default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; media-src * blob: mediastream:; connect-src *; img-src * data: blob:;" />
  <style>
    html, body { margin:0; padding:0; width:100%; height:100%; background:#120810; overflow:hidden; }
    #remote { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; background:#120810; }
    #local {
      position:absolute; top:12px; right:12px; width:112px; height:160px;
      border-radius:14px; object-fit:cover; background:#1a0e14;
      border:1px solid rgba(255,255,255,0.2); transform: scaleX(-1); z-index:2;
      display:${wantVideo ? 'block' : 'none'};
    }
    #status {
      position:absolute; left:12px; bottom:12px; color:rgba(255,255,255,0.75);
      font:600 12px/1.3 -apple-system,sans-serif; z-index:3; max-width:90%;
    }
    #tap {
      display:none; position:absolute; inset:0; z-index:5; align-items:center; justify-content:center;
      background:rgba(12,7,11,0.72); color:#fff; font:700 16px/1.3 -apple-system,sans-serif;
    }
  </style>
</head>
<body>
  <video id="remote" playsinline webkit-playsinline autoplay></video>
  <video id="local" playsinline webkit-playsinline autoplay muted></video>
  <div id="status">Loading…</div>
  <div id="tap">Tap to allow mic${wantVideo ? ' &amp; camera' : ''}</div>
  <script>
    (function () {
      const post = (type, data) => {
        try {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, data || {})));
        } catch (e) {}
      };
      const statusEl = document.getElementById('status');
      const tapEl = document.getElementById('tap');
      const setStatus = (t) => { if (statusEl) statusEl.textContent = t; };

      // Polyfill getUserMedia for older WebViews.
      if (!navigator.mediaDevices) {
        navigator.mediaDevices = {};
      }
      if (!navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia = function (constraints) {
          const legacy = navigator.webkitGetUserMedia || navigator.mozGetUserMedia || navigator.getUserMedia;
          if (!legacy) {
            return Promise.reject(new Error('getUserMedia is not available in this WebView.'));
          }
          return new Promise(function (resolve, reject) {
            legacy.call(navigator, constraints, resolve, reject);
          });
        };
      }

      let client = null;
      let micTrack = null;
      let camTrack = null;
      let wantVideo = ${wantVideo ? 'true' : 'false'};
      let muted = false;
      let cameraOn = true;
      let pendingJoin = null;
      let sdkReady = false;

      function loadSdk() {
        return new Promise(function (resolve, reject) {
          if (window.AgoraRTC) { resolve(); return; }
          var s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/agora-rtc-sdk-ng@4.23.0/AgoraRTC_N.js';
          s.async = true;
          s.onload = function () { resolve(); };
          s.onerror = function () {
            var s2 = document.createElement('script');
            s2.src = 'https://download.agora.io/sdk/release/AgoraRTC_N-4.23.0.js';
            s2.onload = function () { resolve(); };
            s2.onerror = function () { reject(new Error('Could not load Agora SDK.')); };
            document.head.appendChild(s2);
          };
          document.head.appendChild(s);
        });
      }

      async function cleanup() {
        try { if (micTrack) { micTrack.stop(); micTrack.close(); } } catch (e) {}
        try { if (camTrack) { camTrack.stop(); camTrack.close(); } } catch (e) {}
        micTrack = null; camTrack = null;
        try { if (client) { client.removeAllListeners(); await client.leave(); } } catch (e) {}
        client = null;
      }

      async function openDevices() {
        // Prefer native getUserMedia first (unlocks Android WebView), then hand tracks to Agora.
        var constraints = { audio: true, video: wantVideo ? { facingMode: 'user' } : false };
        var stream = await navigator.mediaDevices.getUserMedia(constraints);
        var audioMst = stream.getAudioTracks()[0] || null;
        var videoMst = stream.getVideoTracks()[0] || null;
        if (!audioMst) throw new Error('Microphone not available.');
        return { stream: stream, audioMst: audioMst, videoMst: videoMst };
      }

      async function joinCall(payload) {
        var appId = payload && payload.appId;
        var channel = payload && payload.channel;
        var token = payload && payload.token;
        var uid = payload && payload.uid;
        if (!appId || !channel || !token) {
          post('error', { message: 'Missing call credentials.' });
          return;
        }
        if (!window.isSecureContext) {
          post('error', { message: 'Call page is not a secure context (getUserMedia blocked).' });
          return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          post('error', { message: 'This phone WebView cannot access mic/camera. Open the call in Chrome, or install the Ixoya app build.' });
          return;
        }

        await cleanup();
        setStatus('Starting mic…');
        try {
          await loadSdk();
          sdkReady = true;
          if (!window.AgoraRTC) throw new Error('Agora SDK failed to load.');
          AgoraRTC.setLogLevel(4);

          var devices = await openDevices();
          client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });

          client.on('user-published', async function (user, mediaType) {
            await client.subscribe(user, mediaType);
            if (mediaType === 'audio' && user.audioTrack) {
              user.audioTrack.play();
              post('remote-media', { has: true });
            }
            if (mediaType === 'video' && user.videoTrack) {
              user.videoTrack.play('remote');
              post('remote-media', { has: true });
            }
            setStatus('Connected');
          });
          client.on('user-left', function () {
            post('remote-ended', {});
            post('remote-media', { has: false });
            setStatus('Partner left');
          });

          micTrack = AgoraRTC.createCustomAudioTrack({ mediaStreamTrack: devices.audioMst });
          await micTrack.setEnabled(!muted);

          var localEl = document.getElementById('local');
          if (wantVideo && devices.videoMst) {
            camTrack = AgoraRTC.createCustomVideoTrack({ mediaStreamTrack: devices.videoMst });
            await camTrack.setEnabled(cameraOn);
            if (localEl) {
              localEl.srcObject = new MediaStream([devices.videoMst]);
              localEl.muted = true;
              localEl.play().catch(function () {});
              try { camTrack.play(localEl); } catch (e) {}
            }
          }

          setStatus('Joining…');
          await client.join(appId, channel, token, uid || null);
          var pub = [micTrack];
          if (camTrack) pub.push(camTrack);
          await client.publish(pub);
          setStatus('Live');
          if (tapEl) tapEl.style.display = 'none';
          post('joined', {});
        } catch (e) {
          var message = (e && (e.message || e.code)) ? String(e.message || e.code) : 'Could not start call media.';
          if (/getUserMedia|NotAllowed|Permission|NOT_SUPPORTED|secure/i.test(message)) {
            message = 'Allow mic' + (wantVideo ? '/camera' : '') + ' when prompted, then tap the screen.';
            if (tapEl) tapEl.style.display = 'flex';
            pendingJoin = payload;
          }
          setStatus(message);
          post('error', { message: message });
        }
      }

      async function setMuted(next) {
        muted = !!next;
        try { if (micTrack) await micTrack.setEnabled(!muted); } catch (e) {}
      }
      async function setCamera(next) {
        cameraOn = !!next;
        try { if (camTrack) await camTrack.setEnabled(cameraOn); } catch (e) {}
      }

      function onMessage(raw) {
        var msg = raw;
        try { if (typeof raw === 'string') msg = JSON.parse(raw); } catch (e) { return; }
        if (!msg || !msg.type) return;
        if (msg.type === 'join') {
          pendingJoin = msg.payload;
          joinCall(msg.payload);
        }
        if (msg.type === 'leave') cleanup();
        if (msg.type === 'mute') setMuted(msg.value);
        if (msg.type === 'camera') setCamera(msg.value);
      }

      document.addEventListener('message', function (e) { onMessage(e.data); });
      window.addEventListener('message', function (e) { onMessage(e.data); });

      if (tapEl) {
        tapEl.addEventListener('click', function () {
          if (pendingJoin) joinCall(pendingJoin);
        });
      }

      post('ready', {
        secure: !!window.isSecureContext,
        hasGum: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      });
      setStatus('Ready');
    })();
  </script>
</body>
</html>`;
}

/**
 * Agora via WebView — Expo Go fallback (no native Agora module).
 * Uses https://localhost baseUrl so getUserMedia is available (secure context).
 */
export function AgoraCallWebView({
  active,
  kind,
  join,
  muted,
  cameraOn,
  onError,
  onRemoteEnded,
  onRemoteMedia,
  onJoined,
}: Props) {
  const webRef = useRef<WebView<object>>(null);
  const readyRef = useRef(false);
  const html = useMemo(() => buildHtml(kind), [kind]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const data = JSON.stringify(payload);
    webRef.current?.postMessage(data);
    webRef.current?.injectJavaScript(
      `(function(){try{window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(data)}}));}catch(e){} true;})();`,
    );
  }, []);

  const joinNow = useCallback(() => {
    if (!active || !join || !readyRef.current) return;
    send({
      type: 'join',
      payload: {
        appId: join.appId,
        channel: join.channel,
        token: join.token,
        uid: join.uid,
      },
    });
  }, [active, join, send]);

  useEffect(() => {
    joinNow();
  }, [joinNow, join?.appId, join?.channel, join?.token, join?.uid]);

  useEffect(() => {
    if (!readyRef.current) return;
    send({ type: 'mute', value: muted });
  }, [muted, send]);

  useEffect(() => {
    if (!readyRef.current) return;
    send({ type: 'camera', value: cameraOn });
  }, [cameraOn, send]);

  useEffect(() => {
    if (active) return;
    if (!readyRef.current) return;
    send({ type: 'leave' });
  }, [active, send]);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let msg: {
        type?: string;
        message?: string;
        has?: boolean;
        secure?: boolean;
        hasGum?: boolean;
      } = {};
      try {
        msg = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        readyRef.current = true;
        if (!msg.hasGum) {
          onError?.(
            'Mic/camera API missing in this WebView. Allow permissions, or open Ixoya in Chrome.',
          );
        }
        joinNow();
        send({ type: 'mute', value: muted });
        send({ type: 'camera', value: cameraOn });
        return;
      }
      if (msg.type === 'joined') {
        onJoined?.();
        return;
      }
      if (msg.type === 'remote-media') {
        onRemoteMedia?.(!!msg.has);
        return;
      }
      if (msg.type === 'remote-ended') {
        onRemoteEnded?.();
        return;
      }
      if (msg.type === 'error' && msg.message) {
        onError?.(msg.message);
      }
    },
    [cameraOn, joinNow, muted, onError, onJoined, onRemoteEnded, onRemoteMedia, send],
  );

  if (!active || Platform.OS === 'web') return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <WebView<object>
        ref={webRef}
        originWhitelist={['*']}
        // CRITICAL: https baseUrl → secure context → getUserMedia available
        source={{ html, baseUrl: 'https://localhost/' }}
        style={styles.web}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        allowUniversalAccessFromFileURLs
        mixedContentMode="always"
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaCapturePermissionGrantType="grant"
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        // First tap inside WebView can unlock mic on some Androids.
        startInLoadingState
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
  },
  web: {
    flex: 1,
    backgroundColor: '#120810',
  },
});
