import { api, getToken } from './client';
import type { ProfileCard } from '../types';

export type DiscoverParams = {
  q?: string;
  languages?: string;
  age_min?: number;
  age_max?: number;
  distance?: number | 'anywhere';
  services?: string;
  filter?: string;
  sort?: string;
  limit?: number;
  locality?: 'city';
  paginate?: 1;
  cursor?: string;
  count_only?: 1;
};

export const initialDiscoverParams = {
  locality: 'city', filter: 'all', age_min: 18, age_max: 50, distance: 'anywhere',
  sort: 'matched_language', paginate: 1,
} as const satisfies DiscoverParams;

export type ListingOption = { key: string; label: string };
export type ListingOptions = { tabs: (ListingOption & { group?: string })[]; sorts: ListingOption[] };
type DiscoverResult = {
  profiles: ProfileCard[];
  listing?: ListingOptions;
  matchTotal?: number;
  nextCursor?: string | null;
};

export async function fetchDiscoverMatchCount(params: DiscoverParams = {}) {
  return api<DiscoverResult>('/discover', {
    query: { ...params, paginate: 1, count_only: 1 },
  });
}
type DiscoveryPresence = Pick<ProfileCard, 'id' | 'online' | 'busy' | 'availableToCall' | 'recentlyActive'>;

export async function fetchDiscoverPresence(ids: number[]) {
  return api<{ presence: DiscoveryPresence[] }>('/discover', { query: { paginate: 1, presence: ids.join(',') } });
}
let startupDiscover: { token: string; startedAt: number; request: Promise<DiscoverResult> } | undefined;

export function prefetchInitialDiscover(token: string) {
  if (startupDiscover?.token === token && Date.now() - startupDiscover.startedAt < 10_000) return;

  const prefetch = {
    token,
    startedAt: Date.now(),
    request: api<DiscoverResult>('/discover', { token, query: initialDiscoverParams }),
  };
  startupDiscover = prefetch;
  void prefetch.request.catch(() => {
    if (startupDiscover === prefetch) startupDiscover = undefined;
  });
}

export async function fetchDiscover(params: DiscoverParams = {}, force = false) {
  const isInitialQuery = Object.entries(initialDiscoverParams)
    .every(([key, value]) => params[key as keyof DiscoverParams] === value)
    && params.languages === undefined && params.q === undefined && params.services === undefined
    && params.limit === undefined && params.cursor === undefined;

  if (!force && isInitialQuery && startupDiscover) {
    const prefetched = startupDiscover;
    if (Date.now() - prefetched.startedAt < 10_000 && await getToken() === prefetched.token) {
      const result = await prefetched.request;
      if (startupDiscover === prefetched) startupDiscover = undefined;
      if (await getToken() === prefetched.token) return result;
    }
  }
  return api<DiscoverResult>('/discover', { query: params });
}

export async function likeProfile(id: number) {
  return api<{ message: string }>(`/discover/${id}/like`, { method: 'POST' });
}

export async function passProfile(id: number) {
  return api<{ message: string }>(`/discover/${id}/pass`, { method: 'POST' });
}

export async function fetchProfile(id: number, token?: string) {
  return api<{ profile: ProfileCard }>(`/profile/${id}`, { token });
}

export async function fetchMyProfile() {
  return api<{ profile: import('../types').UserProfile }>('/profile/me');
}
