import { api } from './client';
import type { ProfileCard } from '../types';

export type ConnectionsResponse = {
  type: 'likes' | 'sent' | 'matches';
  count: number;
  profiles: ProfileCard[];
};

export async function fetchLikedProfiles() {
  return api<ConnectionsResponse>('/connections/likes');
}

export async function fetchSentLikedProfiles() {
  return api<ConnectionsResponse>('/connections/sent');
}

export async function fetchMatchedProfiles() {
  return api<ConnectionsResponse>('/connections/matches');
}
