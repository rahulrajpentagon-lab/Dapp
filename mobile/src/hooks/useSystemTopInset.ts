import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Typical status-bar / notch fallback when Safe Area reports 0 (common in Expo Go). */
const ANDROID_STATUS_FALLBACK = StatusBar.currentHeight ?? 28;
const IOS_NOTCH_FALLBACK = 47;

/**
 * Top inset that always clears the status bar / notch / punch-hole.
 */
export function useSystemTopInset() {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'web') return Math.max(insets.top, 0);
  if (Platform.OS === 'android') {
    return Math.max(insets.top, ANDROID_STATUS_FALLBACK, 24);
  }
  return Math.max(insets.top, IOS_NOTCH_FALLBACK);
}
