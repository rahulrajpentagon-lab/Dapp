import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * App-wide best-effort block for screenshots / screen recording.
 * Native: FLAG_SECURE via expo-screen-capture.
 * Web: discourage common capture shortcuts + context menu.
 */
export function useAppCaptureGuard(active = true) {
  useEffect(() => {
    if (!active) return;

    let cancelled = false;

    if (Platform.OS !== 'web') {
      void import('expo-screen-capture')
        .then(async (ScreenCapture) => {
          if (cancelled) return;
      await ScreenCapture.preventScreenCaptureAsync('ixoya-app');
          await ScreenCapture.enableAppSwitcherProtectionAsync?.(0.7).catch(() => undefined);
        })
        .catch(() => undefined);

      return () => {
        cancelled = true;
        void import('expo-screen-capture')
          .then(async (ScreenCapture) => {
        await ScreenCapture.allowScreenCaptureAsync('ixoya-app');
            await ScreenCapture.disableAppSwitcherProtectionAsync?.().catch(() => undefined);
          })
          .catch(() => undefined);
      };
    }

    if (typeof document === 'undefined') return;

    const onContextMenu = (e: Event) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (key === 'p' || key === 's' || (e.shiftKey && key === 's'))) {
        e.preventDefault();
      }
      if (key === 'printscreen') e.preventDefault();
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    document.body?.setAttribute('data-ixoya-secure', '1');

    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
      document.body?.removeAttribute('data-ixoya-secure');
    };
  }, [active]);
}
