import { api } from './client';
import type { ChatMessage, ProfileCard } from '../types';

export type CallKind = 'audio' | 'video';

export type CallProvider = 'agora' | 'webrtc';

export type AgoraJoinInfo = {
  appId: string;
  channel: string;
  token: string;
  uid: number;
  expiresIn?: number;
};

export type CallSession = {
  id: number;
  kind: CallKind | string;
  status: string;
  role?: 'caller' | 'callee';
  profile?: ProfileCard;
  startedAt?: string;
  durationSeconds?: number;
  usageId?: number;
  href?: string;
  provider?: CallProvider;
  agora?: AgoraJoinInfo | null;
};

export async function startRandomCall(kind: CallKind) {
  return api<{
    call: CallSession & { partnerNeedsCoins?: boolean };
    provider?: CallProvider;
    partnerNeedsCoins?: boolean;
  }>('/calls/random', {
    method: 'POST',
    body: { kind },
  });
}

export async function fetchAgoraToken(callId: number) {
  return api<{ provider?: CallProvider; agora?: AgoraJoinInfo | null }>(
    `/calls/${callId}/agora-token`,
  );
}

export async function startCall(profileId: number, kind: CallKind) {
  return api<{
    call: CallSession & { partnerNeedsCoins?: boolean };
    provider?: CallProvider;
    partnerNeedsCoins?: boolean;
  }>('/calls/start', {
    method: 'POST',
    body: { profileId, kind },
  });
}

export async function fetchCall(callId: number, opts?: { lite?: boolean }) {
  return api<{ call: CallSession; provider?: CallProvider }>(`/calls/${callId}`, {
    query: opts?.lite ? { lite: 1 } : undefined,
  });
}

export async function connectCall(callId: number) {
  return api<{ call: CallSession; provider?: CallProvider; message?: string }>(
    `/calls/${callId}/connect`,
    { method: 'POST' },
  );
}

export async function fetchIncomingCalls() {
  return api<{ calls: CallSession[] }>('/calls/incoming');
}

export async function endCall(
  callId: number,
  payload: { durationSeconds?: number; status?: 'ended' | 'missed' } = {},
) {
  return api<{
    message: string;
    call: CallSession;
    chatMessage?: ChatMessage | null;
    conversationId?: number | null;
    coinsCharged?: number;
    balance?: number;
    lowCoins?: boolean;
  }>(`/calls/${callId}/end`, {
    method: 'POST',
    body: payload,
  });
}

/** Hang-up must reach the server so the peer leaves — retry brief network blips. */
export async function endCallReliable(
  callId: number,
  payload: { durationSeconds?: number; status?: 'ended' | 'missed' } = {},
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await endCall(callId, payload);
    } catch (e) {
      lastError = e;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 150 * attempt));
      }
    }
  }
  throw lastError;
}

export async function rateCall(callId: number, stars: number) {
  return api<{
    message: string;
    rating: { id: number; stars: number; rateeId: number };
    profile?: { id: number; ratingAvg: number | null; ratingCount: number } | null;
  }>(`/calls/${callId}/rate`, {
    method: 'POST',
    body: { stars },
  });
}
