import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors } from '../theme/styles';

type ViewMode = 'mobile' | 'full';

const PHONE_W = 390;
const PHONE_H = 844;

function isEmbedMode(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('embed') === '1';
  } catch {
    return false;
  }
}

function readInitialMode(): ViewMode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'full';
  try {
    const q = new URLSearchParams(window.location.search).get('view');
    if (q === 'full') return 'full';
    if (q === 'mobile') return 'mobile';
    const saved = window.localStorage.getItem('ixoya_web_view_mode');
    if (saved === 'full' || saved === 'mobile') return saved;
  } catch {
    /* ignore */
  }
  return window.innerWidth >= 720 ? 'mobile' : 'full';
}

function embedSrc(): string {
  if (typeof window === 'undefined') return '/?embed=1';
  const url = new URL(window.location.href);
  url.searchParams.set('embed', '1');
  url.searchParams.delete('view');
  return url.pathname + url.search + url.hash;
}

type Props = { children: React.ReactNode };

/** On web: toggle a real phone-sized preview (iframe) vs full-width desktop layout. */
export function WebAppShell({ children }: Props) {
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<ViewMode>(readInitialMode);
  const embed = isEmbedMode();

  const persist = useCallback((next: ViewMode) => {
    setMode(next);
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('ixoya_web_view_mode', next);
      const url = new URL(window.location.href);
      url.searchParams.set('view', next);
      url.searchParams.delete('embed');
      window.history.replaceState({}, '', url.toString());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onPop = () => setMode(readInitialMode());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const scale = useMemo(() => {
    if (mode !== 'mobile') return 1;
    const padX = 48;
    const padY = 110;
    const sx = (width - padX) / PHONE_W;
    const sy = (height - padY) / PHONE_H;
    return Math.min(1, Math.max(0.55, Math.min(sx, sy)));
  }, [mode, width, height]);

  if (Platform.OS !== 'web' || embed) {
    return <>{children}</>;
  }

  const toolbar = (
    <View style={styles.toolbar}>
      <Text style={styles.toolbarTitle}>
        {mode === 'mobile' ? 'Mobile app view' : 'Ixoya web'}
      </Text>
      <Pressable
        onPress={() => persist(mode === 'mobile' ? 'full' : 'mobile')}
        style={styles.toolbarBtn}
        accessibilityRole="button"
        accessibilityLabel={
          mode === 'mobile' ? 'Switch to full width view' : 'Switch to mobile app view'
        }
      >
        <Text style={styles.toolbarBtnText}>
          {mode === 'mobile' ? 'Full width' : 'Mobile app view'}
        </Text>
      </Pressable>
    </View>
  );

  if (mode === 'full') {
    return (
      <View style={styles.fullRoot}>
        {toolbar}
        <View style={styles.fullBody}>{children}</View>
      </View>
    );
  }

  return (
    <View style={styles.stage}>
      {toolbar}
      <View style={styles.stageCenter}>
        <View
          style={[
            styles.phoneShell,
            {
              width: PHONE_W,
              height: PHONE_H,
              transform: [{ scale }],
            },
          ]}
        >
          <View style={styles.notch} pointerEvents="none" />
          {/* iframe gives the app a true phone-sized window for layout */}
          {React.createElement('iframe', {
            title: 'Ixoya mobile preview',
            src: embedSrc(),
            style: {
              width: '100%',
              height: '100%',
              border: '0',
              background: colors.bg,
              display: 'block',
            },
          })}
          <View style={styles.homeBar} pointerEvents="none" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fullRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fullBody: {
    flex: 1,
  },
  stage: {
    flex: 1,
    backgroundColor: '#07050a',
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage:
            'radial-gradient(900px 480px at 50% -10%, rgba(255,75,145,0.16), transparent 60%), linear-gradient(180deg, #120810, #07050a)',
        } as object)
      : {}),
  },
  toolbar: {
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(12,7,11,0.92)',
  },
  toolbarTitle: {
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.2,
  },
  toolbarBtn: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(255,141,163,0.35)',
  },
  toolbarBtnText: {
    color: colors.accentText,
    fontWeight: '800',
    fontSize: 12,
  },
  stageCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneShell: {
    borderRadius: 42,
    overflow: 'hidden',
    backgroundColor: '#0c070b',
    borderWidth: 10,
    borderColor: '#1c1218',
    ...(Platform.OS === 'web'
      ? ({
          boxShadow: '0 28px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)',
        } as object)
      : { elevation: 24 }),
  },
  notch: {
    position: 'absolute',
    top: 10,
    left: '50%',
    marginLeft: -54,
    width: 108,
    height: 28,
    borderRadius: 18,
    backgroundColor: '#050308',
    zIndex: 5,
  },
  homeBar: {
    position: 'absolute',
    bottom: 8,
    left: '50%',
    marginLeft: -54,
    width: 108,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.28)',
    zIndex: 5,
  },
});
