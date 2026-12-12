import { Platform } from 'react-native';

/** Dedicated staff entry. Prefer hash so Expo web works without SPA rewrites. */
export const ADMIN_WEB_PATH = '/admin';
export const ADMIN_WEB_HASH = '#/admin';

function normalizePath(raw: string): string {
  const cleaned = (raw || '/').replace(/\/+$/, '');
  return cleaned || '/';
}

export function getWebPathname(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '/';
  return normalizePath(window.location.pathname || '/');
}

function getWebHashPath(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '';
  const hash = (window.location.hash || '').replace(/^#/, '');
  if (!hash) return '';
  return normalizePath(hash.startsWith('/') ? hash : `/${hash}`);
}

/** True when the browser is on the dedicated admin URL (`/admin` or `#/admin`). */
export function isAdminWebRoute(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const hashPath = getWebHashPath();
  if (hashPath === ADMIN_WEB_PATH || hashPath.startsWith(`${ADMIN_WEB_PATH}/`)) {
    return true;
  }
  const path = getWebPathname();
  return path === ADMIN_WEB_PATH || path.startsWith(`${ADMIN_WEB_PATH}/`);
}

export function setWebPath(path: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const next = path.startsWith('/') ? path : `/${path}`;
  if (next === ADMIN_WEB_PATH || next.startsWith(`${ADMIN_WEB_PATH}/`)) {
    if (window.location.hash !== `#${next}`) {
      window.location.hash = next;
    }
    return;
  }
  if (window.location.hash) {
    window.location.hash = '';
  }
}

export function goToAdminLoginUrl(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.assign(`${window.location.origin}/${ADMIN_WEB_HASH}`);
  }
}

export function goToAppHomeUrl(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.assign(`${window.location.origin}/`);
  }
}
