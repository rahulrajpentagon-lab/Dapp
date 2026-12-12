import { File } from 'expo-file-system';
import { api, ApiError } from './client';

export type EarningsSummary = {
  showEarnings: boolean;
  totalEarningsInr: number;
  todayEarningsInr?: number;
  transferredInr: number;
  pendingWithdrawInr: number;
  heldTodayInr?: number;
  availableInr: number;
  minWithdrawInr: number;
  currency: string;
  rates: {
    chat: number;
    voice: number;
    videoMask: number;
    videoOpen: number;
    currency?: string;
    unit?: string;
  };
  earningRates?: {
    chatPerMessageInr: number;
    voicePerSecondInr: number;
    voicePerMinuteInr: number;
    videoMaskPerSecondInr: number;
    videoMaskPerMinuteInr: number;
    videoOpenPerSecondInr: number;
    videoOpenPerMinuteInr: number;
  };
  breakdown: {
    chat: number;
    audio: number;
    video: number;
    referral?: number;
  };
  stats: {
    chatSessions: number;
    messages: number;
    audioCalls: number;
    videoCalls: number;
    audioMinutes: number;
    videoMinutes: number;
  };
  bank: {
    legalName: string | null;
    bankName: string | null;
    accountNumber?: string | null;
    ifsc?: string | null;
  };
};

export type WithdrawalRow = {
  id: number;
  amount: number;
  status: string;
  note?: string | null;
  adminNote?: string | null;
  bank?: { legalName?: string | null; bankName?: string | null } | null;
  requestedAt?: string | null;
  processedAt?: string | null;
  time?: string | null;
};

export type EarningsActivity = {
  id: string;
  kind: string;
  label: string;
  detail: string;
  amount: number;
  status?: string;
  at?: string | null;
  time?: string | null;
};

export type EarningsDay = {
  date: string;
  label: string;
  total: number;
  chat: number;
  audio: number;
  video: number;
  referral?: number;
  count: number;
  items: EarningsActivity[];
  hasMoreItems?: boolean;
};

export type EarningsResponse = {
  earnings: EarningsSummary;
  withdrawals: WithdrawalRow[];
  activity: EarningsActivity[];
  days?: EarningsDay[];
  canWithdraw: boolean;
  hasBank?: boolean;
  payoutPending?: boolean;
  payoutVerified?: boolean;
  bankVerificationStatus?: 'unverified' | 'pending' | 'verified' | 'invalid' | string;
  bankVerificationRemarks?: string | null;
  payoutVideoVerificationEnabled?: boolean;
  payoutVerificationPending?: boolean;
  payoutReverificationRequired?: boolean;
  message?: string;
};

export async function fetchEarnings() {
  return api<EarningsResponse>('/earnings');
}

export async function fetchTodayEarnings() {
  return api<{ earnings: Pick<EarningsSummary, 'todayEarningsInr'> }>('/earnings', {
    query: { summary: 1 },
  });
}

export type WithdrawalFilter = 'all' | 'pending' | 'paid' | 'rejected';

export function fetchWithdrawalHistory(status: WithdrawalFilter, cursor?: string) {
  return api<{ withdrawals: WithdrawalRow[]; nextCursor: string | null }>(
    '/earnings/withdrawals',
    { query: { status, cursor } },
  );
}

export function fetchDayActivity(date: string, cursor?: string) {
  return api<{ items: EarningsActivity[]; nextCursor: string | null }>(
    '/earnings/activity',
    { query: { date, cursor } },
  );
}

export async function requestWithdraw(amount: number, note?: string) {
  return api<{
    message: string;
    withdrawal: WithdrawalRow;
    earnings: EarningsSummary;
    canWithdraw: boolean;
  }>('/earnings/withdraw', {
    method: 'POST',
    body: { amount, note: note || undefined },
  });
}

export async function cancelWithdraw(id: number) {
  return api<{
    message: string;
    withdrawal: WithdrawalRow;
    earnings: EarningsSummary;
    canWithdraw: boolean;
  }>(`/earnings/withdrawals/${id}/cancel`, { method: 'POST' });
}

export type WithdrawalChallenge = { challengeId: string; digits: number[]; cameraPreviewVisibility?: number };

export async function startWithdrawalVerification() {
  try {
    return await api<WithdrawalChallenge>('/earnings/withdrawal-verification/challenge', {
      method: 'POST', timeoutMs: 20000,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 0) {
      throw new Error('Could not connect to start verification. Check your internet connection and retry.');
    }
    throw error;
  }
}

export async function submitWithdrawalVerification(challenge: WithdrawalChallenge, uri: string) {
  const video = new File(uri);
  if (!video.exists || !video.size) throw new Error('The recording could not be read. Record it again.');
  const body = new FormData();
  body.append('challengeId', challenge.challengeId);
  body.append('digits', challenge.digits.join(''));
  body.append('video', video);
  const upload = () => api<{ message: string }>('/earnings/withdrawal-verification', {
    method: 'POST', body, timeoutMs: 60000,
  });
  try {
    return await upload();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 0) throw error;
  }
  try {
    return await upload();
  } catch (error) {
    if (error instanceof ApiError && error.status === 0) {
      throw new Error('Could not upload your video. Check your internet connection and retry.');
    }
    throw error;
  }
}
