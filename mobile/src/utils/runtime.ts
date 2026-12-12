import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';

type ExpoConstantsModule = {
  appOwnership?: string | null;
  executionEnvironment?: string | null;
};

function expoConstants(): ExpoConstantsModule | null {
  return (NativeModules.ExponentConstants as ExpoConstantsModule | undefined) ?? null;
}

/** True when running inside Expo Go (no custom native modules). */
export function isExpoGo() {
  const c = expoConstants();
  return c?.appOwnership === 'expo' || c?.executionEnvironment === 'storeClient';
}

/**
 * react-native-agora only works when the native module is linked.
 * Never `require('react-native-agora')` just to detect — the JS package loads in
 * Expo Go and then crashes with "doesn't seem to be linked" / "cannot create engine".
 */
export function canUseNativeAgora() {
  if (Platform.OS === 'web') return false;
  if (isExpoGo()) return false;

  // react-native-agora registers as `AgoraRtcNg` through TurboModuleRegistry in
  // the New Architecture. TurboModules are not guaranteed to appear in the
  // enumerable NativeModules object, so checking its keys alone incorrectly
  // routes production Android builds through the website call WebView.
  try {
    if (TurboModuleRegistry.get<TurboModule>('AgoraRtcNg')) return true;
  } catch {
    // Fall through to legacy module names for older native builds.
  }

  return Boolean(NativeModules.AgoraRtcNg) || Object.keys(NativeModules).some((name) => /agora/i.test(name));
}
