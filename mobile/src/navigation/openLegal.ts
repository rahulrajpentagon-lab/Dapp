import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import type { LegalDocParam } from './types';

/** Open the in-app legal page from any navigator that contains a Legal screen. */
export function openLegalDoc(navigation: NavigationProp<ParamListBase>, doc: LegalDocParam) {
  let current: NavigationProp<ParamListBase> | undefined = navigation;
  while (current) {
    const names = (current.getState?.()?.routeNames || []) as string[];
    if (names.includes('Legal')) {
      current.navigate('Legal', { doc });
      return;
    }
    current = current.getParent?.();
  }
  navigation.navigate('Legal', { doc });
}
