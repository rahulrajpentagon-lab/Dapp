import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Typical Android 3-button nav height when Safe Area reports 0 (common in Expo Go). */
const ANDROID_NAV_FALLBACK = 48;

/**
 * Bottom inset that always clears the system gesture / nav bar.
 * Prefer reported safe-area; fall back on Android when the inset is missing.
 */
export function useSystemBottomInset() {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'web') return Math.max(insets.bottom, 10);
  if (Platform.OS === 'android') return Math.max(insets.bottom, ANDROID_NAV_FALLBACK);
  return Math.max(insets.bottom, 0);
}
