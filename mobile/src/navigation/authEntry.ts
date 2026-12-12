import type { AuthStackParamList } from './types';
import { goToAdminLoginUrl } from './adminPath';

/** When set, the next Auth stack mount opens this screen instead of Welcome. */
let pendingAuthScreen: keyof AuthStackParamList | null = null;

export function requestOpenLogin() {
  pendingAuthScreen = 'Login';
}

/** Opens the dedicated admin URL on web (`/admin`). */
export function requestOpenAdminLogin() {
  goToAdminLoginUrl();
}

export function consumeOpenLogin(): keyof AuthStackParamList {
  const next = pendingAuthScreen;
  pendingAuthScreen = null;
  return next || 'Welcome';
}
