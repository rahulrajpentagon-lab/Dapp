import { useEffect } from 'react';
import { Platform } from 'react-native';

/** Applies screen capture protection for the duration of a call. */
export function useCallSecurity(active: boolean) {
  useEffect(() => {
    if (!active) return;

    if (Platform.OS !== 'web') {
      const protection = import('expo-screen-capture').then(async (ScreenCapture) => {
        await ScreenCapture.preventScreenCaptureAsync('ixoya-call');
        await ScreenCapture.enableAppSwitcherProtectionAsync?.(0.65).catch(() => undefined);
      }).catch(() => undefined);

      return () => {
        void protection.then(() => import('expo-screen-capture'))
          .then(async (ScreenCapture) => {
            await ScreenCapture.allowScreenCaptureAsync('ixoya-call');
            await ScreenCapture.disableAppSwitcherProtectionAsync?.().catch(() => undefined);
          })
          .catch(() => undefined);
      };
    }

    if (typeof document === 'undefined') return;

    const blockContextMenu = (event: Event) => event.preventDefault();
    const blockCaptureShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'printscreen' || ((event.metaKey || event.ctrlKey) && (key === 'p' || key === 's'))) {
        event.preventDefault();
      }
    };
    document.addEventListener('contextmenu', blockContextMenu);
    document.addEventListener('keydown', blockCaptureShortcuts);
    document.body?.setAttribute('data-ixoya-call-secure', '1');

    return () => {
      document.removeEventListener('contextmenu', blockContextMenu);
      document.removeEventListener('keydown', blockCaptureShortcuts);
      document.body?.removeAttribute('data-ixoya-call-secure');
    };
  }, [active]);
}
