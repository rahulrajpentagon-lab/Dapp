import { api } from './client';
import type { UserProfile } from '../types';

export type BlockedMember = {
  id: number;
  name: string;
  photo?: string | null;
  city?: string | null;
  gender?: string | null;
};

export type MemberWarning = {
  id: string;
  title: string;
  body: string;
  createdAt?: string | null;
};

export async function updateProfileSettings(payload: {
  settings?: Record<string, unknown>;
  maskOn?: boolean;
  chat?: boolean;
  voice?: boolean;
  video?: boolean;
}) {
  return api<{ message: string; user: UserProfile }>('/settings', {
    method: 'PATCH',
    body: payload,
  });
}

export async function fetchBlocklist() {
  return api<{ blocks: BlockedMember[] }>('/profile/blocks');
}

export async function unblockMember(id: number) {
  return api<{ message: string }>(`/profile/${id}/block`, { method: 'DELETE' });
}

export async function blockMember(id: number) {
  return api<{ message: string }>(`/profile/${id}/block`, { method: 'POST' });
}

export async function reportMember(
  id: number,
  payload: { reason?: string; details?: string; messageId?: number } = {},
) {
  return api<{ message: string; reference?: number }>(`/profile/${id}/report`, {
    method: 'POST',
    body: payload,
  });
}

export async function fetchWarnings() {
  return api<{ warnings: MemberWarning[] }>('/profile/warnings');
}

export type LocationUpdate = {
  city?: string;
  state?: string;
  country?: string;
  source?: 'gps' | 'ip' | 'manual';
  latitude?: number;
  longitude?: number;
  accuracy?: number;
};

export async function updateMyCity(place: { city: string; state: string; country: string }) {
  return updateMyLocation({ ...place, source: 'manual' });
}

export async function updateMyLocation(place: LocationUpdate) {
  return api<{
    location: {
      city: string | null;
      district: string | null;
      state: string | null;
      country: string | null;
      latitude: number | null;
      longitude: number | null;
      locationSource: string | null;
    };
    skipped?: boolean;
  }>('/profile/me/city', {
    method: 'PATCH',
    body: place,
  });
}

export async function deleteMyAccount() {
  return api<{ message: string; deleted: boolean }>('/profile/me', {
    method: 'DELETE',
  });
}
