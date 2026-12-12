import { api } from './client';
import type { UserProfile } from '../types';

export async function requestOtp(email: string, purpose: 'login' | 'register' = 'login') {
  return api<{
    message: string;
    email: string;
    mailed?: boolean;
    localCodeReady?: boolean;
  }>('/auth/otp', {
    method: 'POST',
    body: { email, purpose, otpLength: 4 },
    auth: false,
  });
}

export async function verifyOtp(email: string, code: string) {
  const res = await api<{
    message: string;
    token: string;
    user: UserProfile;
    registrationComplete: boolean;
  }>('/auth/verify', {
    method: 'POST',
    body: { email, code },
    auth: false,
  });
  return res;
}

export async function fetchMe(token?: string) {
  return api<{ user: UserProfile }>('/auth/me', { token });
}

/** Keep the signed-in user marked online while the app is open. */
export async function pingPresence() {
  return api<{ ok: boolean; online: boolean; lastSeenAt?: string | null }>('/auth/presence', {
    method: 'POST',
  });
}

export async function logout(token: string) {
  await api('/auth/logout', { method: 'POST', token });
}
