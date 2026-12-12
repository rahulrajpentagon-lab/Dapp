import AsyncStorage from '@react-native-async-storage/async-storage';
import { ADMIN_EMAIL_KEY, ADMIN_TOKEN_KEY, API_URL } from '../config';
import { ApiError, parseApiBody } from './client';

export type AdminMember = {
  id: string;
  profileId?: string;
  name: string;
  email: string;
  phone?: string | null;
  city?: string;
  country?: string | null;
  state?: string | null;
  district?: string | null;
  gender?: string | null;
  age?: number | null;
  joined?: string;
  lastActive?: string | null;
  status?: string;
  statusRaw?: string;
  blocked?: boolean;
  online?: boolean;
  live?: boolean;
  verified?: string;
  selfieStatus?: string | null;
  earning?: boolean;
  photo?: string | null;
  photos?: string[];
  clearPhotos?: string[];
  publicPhotos?: string[];
  registrationComplete?: boolean;
  maskOn?: boolean;
  conversationCount?: number;
  messageCount?: number;
  dob?: string | null;
  bio?: string | null;
  languages?: string[];
  education?: string | null;
  occupation?: string | null;
  maritalStatus?: string | null;
  interests?: string[];
  legalName?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  earnings?: {
    showEarnings?: boolean;
    totalEarningsInr?: number;
    transferredInr?: number;
    pendingWithdrawInr?: number;
    availableInr?: number;
    breakdown?: { chat?: number; audio?: number; video?: number };
  };
  withdrawals?: {
    id: number;
    amount: number;
    status: string;
    note?: string | null;
    adminNote?: string | null;
    bank?: {
      legalName?: string | null;
      bankName?: string | null;
      accountNumber?: string | null;
      ifsc?: string | null;
    } | null;
    requestedAt?: string | null;
    time?: string | null;
  }[];
  talkPlan?: string | null;
  coins?: number;
  chats?: number;
  voice?: number;
  video?: number;
  talkTotals?: {
    chats: number;
    audioCalls: number;
    videoCalls: number;
    messagesSent: number;
    totalCallSeconds: number;
    totalPaid: number;
  };
  talkUsages?: {
    id: number;
    kind: string;
    status: string;
    planKey?: string | null;
    startedAt?: string | null;
    endedAt?: string | null;
    durationSeconds: number;
    messageCount: number;
    messagesSent: number;
    messagesReceived: number;
  }[];
  notes?: string | null;
  verificationVideoUrl?: string | null;
  verificationSnapshotUrl?: string | null;
  verificationDetectedGender?: string | null;
  verificationAt?: string | null;
  verificationDuration?: number | null;
  verificationGenderConfidence?: number | null;
  verificationEstimatedAge?: number | null;
};

export type AdminStats = {
  members: number;
  registered: number;
  online?: number;
  verified: number;
  pendingVerification: number;
  suspended: number;
  blocked?: number;
  earning: number;
  women: number;
  men: number;
  conversations?: number;
  messages?: number;
  pendingWithdrawals?: number;
  pendingWithdrawInr?: number;
  paidWithdrawInr?: number;
};

async function adminFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (options.auth !== false) {
    const token = await AsyncStorage.getItem(ADMIN_TOKEN_KEY);
    if (token) headers['X-Admin-Key'] = token;
  }

  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_URL}${path.startsWith('/') ? path : `/${path}`}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    text = await response.text();
  } catch {
    throw new ApiError('Could not connect to Ixoya.', 0);
  }

  const data = parseApiBody(text, response.status);

  if (!response.ok) {
    const payload = data as { message?: string } | null;
    throw new ApiError(typeof payload?.message === 'string' ? payload.message : 'The request could not be completed.', response.status);
  }

  return data as T;
}

export async function requestAdminPasswordLink(email: string) {
  return adminFetch<{ message: string }>('/admin/password/forgot', {
    method: 'POST',
    body: { email },
    auth: false,
  });
}

export type AdminIdentity = { email: string; name: string; isSuperAdmin: boolean };

export async function fetchAdminIdentity() {
  return adminFetch<{ admin: AdminIdentity }>('/admin/me');
}

export async function fetchAdminAccounts() {
  return adminFetch<{ accounts: string[] }>('/admin/accounts');
}

export async function addAdminAccount(email: string, password: string) {
  return adminFetch<{ email: string; message: string }>('/admin/accounts', {
    method: 'POST',
    body: { email, password },
  });
}

export async function updateAdminAccount(currentEmail: string, email: string, password?: string) {
  return adminFetch<{ email: string; message: string }>('/admin/accounts', {
    method: 'PATCH',
    body: { currentEmail, email, password },
  });
}

export async function adminLogin(email: string, password: string) {
  const res = await adminFetch<{
    message: string;
    token: string;
    admin: AdminIdentity;
  }>('/admin/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
  await AsyncStorage.setItem(ADMIN_TOKEN_KEY, res.token);
  await AsyncStorage.setItem(ADMIN_EMAIL_KEY, res.admin.email);
  return res;
}

export async function adminLogout() {
  try {
    await adminFetch('/admin/session', { method: 'DELETE' });
  } catch {
    // Clear local storage even if the session has expired or the device is offline.
  } finally {
    await AsyncStorage.multiRemove([ADMIN_TOKEN_KEY, ADMIN_EMAIL_KEY]);
  }
}

export async function getAdminToken() {
  return AsyncStorage.getItem(ADMIN_TOKEN_KEY);
}

export async function getAdminEmail() {
  return AsyncStorage.getItem(ADMIN_EMAIL_KEY);
}

export async function fetchAdminStats() {
  return adminFetch<AdminStats>('/admin/stats');
}

export async function fetchAdminUsers(params?: { q?: string; status?: string }) {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs}` : '';
  return adminFetch<{ users: AdminMember[]; total: number }>(`/admin/users${suffix}`);
}

export async function fetchAdminUser(id: string) {
  return adminFetch<{ user: AdminMember }>(`/admin/users/${encodeURIComponent(id)}`);
}

export async function updateAdminUser(
  id: string,
  patch: {
    status?: string;
    verified?: string | boolean;
    selfieStatus?: string;
    earningJoined?: boolean;
    notes?: string;
    coins?: number;
    coinsAdjust?: number;
  },
) {
  return adminFetch<{ message: string; user: AdminMember }>(
    `/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: patch },
  );
}

export type AdminCoinSettings = {
  coinPackCoins: number;
  coinPackPriceInr: number;
  coinPriceInr: number;
  messageCoins: number;
  imageMessageCoins?: number;
  voiceMessageCoins?: number;
  audioCoinsPerMin: number;
  videoMaskCoinsPerMin: number;
  videoOpenCoinsPerMin: number;
  womanEarnChatInr: number;
  womanEarnVoiceInr: number;
  womanEarnVideoMaskInr: number;
  womanEarnVideoOpenInr: number;
  womanSharePct: number;
  adminCommissionPct: number;
  chatVoiceMaxSeconds?: number;
  chatVoicePlaybackLimit?: number;
  chatTextTtlSeconds?: number;
  chatImageViewTtlSeconds?: number;
  lowBalancePopupEnabled?: boolean;
  lowBalanceThresholdInr?: number;
  lowBalanceTitle?: string;
  lowBalanceMessage?: string;
  lowBalanceCooldownSeconds?: number;
};

export async function fetchAdminCoinSettings() {
  return adminFetch<{
    settings: AdminCoinSettings;
    rates: Record<string, number>;
    womanRates: Record<string, number | string>;
    help: Record<string, string>;
  }>('/admin/coin-settings');
}

export async function updateAdminCoinSettings(settings: AdminCoinSettings) {
  return adminFetch<{
    message: string;
    settings: AdminCoinSettings;
    rates: Record<string, number>;
    womanRates: Record<string, number | string>;
  }>('/admin/coin-settings', {
    method: 'PUT',
    body: settings,
  });
}
