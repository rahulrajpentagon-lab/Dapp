/**
 * Shared Ixoya API — mobile and website use the same Laravel backend
 * and MySQL database (`ixoya_local_live`). Keep EXPO_PUBLIC_API_URL in sync with
 * website VITE_API_URL.
 *
 * Android emulator tip: use http://10.0.2.2:8000/api instead of 127.0.0.1
 * (10.0.2.2 maps to the host machine loopback).
 */
export const ANDROID_EMULATOR_API_URL = 'http://10.0.2.2:8000/api';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ||
  'https://ixoya.com/api';

/** Laravel public root (no /api) — storage, placeholders, etc. */
export const MEDIA_ORIGIN = API_URL.replace(/\/api\/?$/, '');

/** Gender-matched fallback photo hosted by the shared backend. */
export function genderDummyPhotoUrl(gender?: string | null): string {
  const g = String(gender || '').trim().toLowerCase();
  const file =
    g === 'man' || g === 'male' || g === 'm'
      ? 'man.png'
      : g === 'woman' || g === 'female' || g === 'f'
      ? 'woman.png'
        : 'default.jpg';
  return `${MEDIA_ORIGIN}/profile-defaults/${file}`;
}

/**
 * Website origin used to open live calls in Chrome when Expo Go
 * cannot load native Agora / getUserMedia (HTTPS required for mic/camera).
 */
export const WEB_ORIGIN =
  process.env.EXPO_PUBLIC_WEB_ORIGIN?.replace(/\/$/, '') ||
  'https://ixoya.com';

export const DEMO_OTP = '';

/** Staff email from Laravel ADMIN_EMAIL — normal login with this address opens admin sign-in. */
export const ADMIN_EMAIL = 'rahulraj.pentagon@gmail.com';

export function isAdminEmail(email: string | null | undefined): boolean {
  return String(email || '')
    .trim()
    .toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export const TOKEN_KEY = 'ixoya_token';
export const ADMIN_TOKEN_KEY = 'ixoya_admin_token';
export const ADMIN_EMAIL_KEY = 'ixoya_admin_email';
