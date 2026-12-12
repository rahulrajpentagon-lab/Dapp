import { canUseNativeAgora } from './runtime';

export function loadNativeAgora(): typeof import('react-native-agora') | null {
  if (!canUseNativeAgora()) return null;
  try {
    // The package must only be evaluated once the native module is available.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-agora');
  } catch {
    return null;
  }
}
