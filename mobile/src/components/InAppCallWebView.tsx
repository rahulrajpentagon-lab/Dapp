import { appErrorMessage, setAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { getToken } from '../api/client';
import { WEB_ORIGIN } from '../config';

type Props = {
  kind: 'audio' | 'video';
  profileId: number;
  profileName?: string;
  callId?: number | null;
  /** Already-started call where this user is the caller. */
  outgoing?: boolean;
  onClose: () => void;
};

/**
 * In-app call surface for Expo Go / builds without native Agora.
 * Loads the HTTPS Call page inside a full-screen WebView (no Chrome handoff).
 */
export function InAppCallWebView({ kind, profileId, profileName, callId, outgoing, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();
  const [url, setUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const closingRef = useRef(false);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    onClose();
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (!micPerm?.granted) {
          const res = await requestMicPerm();
          if (!res.granted) {
            if (!cancelled) setError('Microphone permission is required for calls.');
            return;
          }
        }
        if (kind === 'video' && !camPerm?.granted) {
          const res = await requestCamPerm();
          if (!res.granted) {
            if (!cancelled) setError('Camera permission is required for video calls.');
            return;
          }
        }

        const token = await getToken();
        if (!token) {
          if (!cancelled) setError('Please sign in again, then retry the call.');
          return;
        }

        const params = new URLSearchParams({
          kind: kind === 'video' ? 'video' : 'audio',
          access_token: token,
          embed: '1',
        });
        if (callId && outgoing) params.set('outgoing', String(callId));
        else if (callId) params.set('session', String(callId));
        const next = `${WEB_ORIGIN}/app/call/${profileId}?${params.toString()}`;
        if (cancelled) return;
        setUrl(next);
        setReady(true);
      } catch (e) {
        if (!cancelled) {
          setError(appErrorMessage(e, 'Could not start the call.'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    callId,
    outgoing,
    camPerm?.granted,
    kind,
    micPerm?.granted,
    profileId,
    requestCamPerm,
    requestMicPerm,
  ]);

  const onCallPageFailure = () => {
    setLoading(false);
    setAppFailure(true);
    close();
  };

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data) as { type?: string };
        if (data?.type === 'call-ended' || data?.type === 'call-close') {
          close();
        }
      } catch {
        /* ignore */
      }
    },
    [close],
  );

  const onNav = useCallback(
    (nav: WebViewNavigation) => {
      const href = nav.url || '';
      if (!href || href === 'about:blank') return;
      // After hang-up the SPA leaves /call/ — close the native sheet.
      if (ready && !href.includes('/call/') && !href.includes('access_token')) {
        close();
      }
    },
    [close, ready],
  );

  const injected = useMemo(
    () => `
      (function () {
        try {
          window.__IXOYA_EMBED__ = true;
          document.documentElement.classList.add('ixoya-embed');
        } catch (e) {}
        true;
      })();
    `,
    [],
  );

  return (
    <View style={styles.root}>
      {url ? (
        <WebView
          source={{ uri: url }}
          style={styles.webview}
          originWhitelist={['*']}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grant"
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo
          setSupportMultipleWindows={false}
          mixedContentMode="always"
          allowsBackForwardNavigationGestures={false}
          startInLoadingState
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onMessage={onMessage}
          onNavigationStateChange={onNav}
          injectedJavaScriptBeforeContentLoaded={injected}
          onError={onCallPageFailure}
          onHttpError={onCallPageFailure}
        />
      ) : null}

      {(loading || !ready || !!error) && (
        <View
          style={[styles.overlay, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 20 }]}
          pointerEvents={error ? 'auto' : 'none'}
        >
          {!error ? (
            <>
              <ActivityIndicator color="#ff4b91" size="large" />
              <Text style={styles.title}>{profileName || 'Calling…'}</Text>
              <Text style={styles.sub}>
                {kind === 'video' ? 'Starting video call' : 'Starting voice call'}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Call unavailable</Text>
              <Text style={styles.error}>{error}</Text>
              <Pressable style={styles.btn} onPress={close}>
                <Text style={styles.btnText}>Close</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0c070b' },
  webview: { flex: 1, backgroundColor: '#0c070b' },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0c070b',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 28,
    zIndex: 2,
  },
  title: { color: '#fff', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.7)', fontWeight: '600', fontSize: 15 },
  error: { color: '#ff8fab', textAlign: 'center', marginTop: 8, lineHeight: 20 },
  btn: {
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 28,
    borderRadius: 999,
    backgroundColor: '#ff4b91',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#2a0a14', fontWeight: '800', fontSize: 15 },
});
