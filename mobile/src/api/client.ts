import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { API_URL, TOKEN_KEY } from '../config';

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  code?: string;
  action?: string;
  partnerPays?: boolean;
  lowCoins?: boolean;
  balance?: number;
  needed?: number;

  constructor(
    message: string,
    status: number,
    errors?: Record<string, string[]>,
    code?: string,
    action?: string,
    extra?: { partnerPays?: boolean; lowCoins?: boolean; balance?: number; needed?: number },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.code = code;
    this.action = action;
    this.partnerPays = extra?.partnerPays;
    this.lowCoins = extra?.lowCoins;
    this.balance = extra?.balance;
    this.needed = extra?.needed;
    // Hermes/RN: keep instanceof working across bundles.
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/** Duck-typed check — Hermes often breaks `instanceof ApiError`. */
export function isApiError(e: unknown): e is ApiError {
  if (!e || typeof e !== 'object') return false;
  if (e instanceof ApiError) return true;
  const anyErr = e as { name?: string; status?: number; message?: string };
  return anyErr.name === 'ApiError' || typeof anyErr.status === 'number';
}

export function isUnauthorized(e: unknown): boolean {
  return isApiError(e) && e.status === 401;
}

/** In-memory mirror so API calls keep working even if AsyncStorage lags/fails mid-wizard. */
let memoryToken: string | null | undefined;
let tokenRead: Promise<string | null> | undefined;
let tokenWrite = Promise.resolve();
const expiredSessionListeners = new Set<() => void>();

export async function getToken(): Promise<string | null> {
  if (memoryToken !== undefined) return memoryToken;
  tokenRead ??= AsyncStorage.getItem(TOKEN_KEY)
    .then(stored => {
      if (memoryToken === undefined) memoryToken = stored;
      return memoryToken;
    })
    .catch(() => memoryToken ?? null)
    .finally(() => { tokenRead = undefined; });
  return tokenRead;
}

export async function setToken(token: string | null): Promise<void> {
  memoryToken = token;
  tokenWrite = tokenWrite.then(() =>
    token ? AsyncStorage.setItem(TOKEN_KEY, token) : AsyncStorage.removeItem(TOKEN_KEY),
  ).catch(() => undefined);
  await tokenWrite;
}

export function onMemberSessionExpired(listener: () => void) {
  expiredSessionListeners.add(listener);
  return () => { expiredSessionListeners.delete(listener); };
}

export function handleMemberUnauthorized(status: number, rejectedToken: string | null) {
  if (status !== 401 || !rejectedToken || memoryToken !== rejectedToken) return;
  // Clear memory synchronously so simultaneous failures only notify once.
  void setToken(null);
  expiredSessionListeners.forEach(listener => listener());
}

export function parseApiBody(text: string, status: number): unknown {
  if (!text.trim() && (status === 204 || status === 205 || status >= 400)) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('Invalid API response.', status >= 500 ? status : 502);
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  /** Force a specific bearer token (e.g. from AuthContext). */
  token?: string | null;
  timeoutMs?: number;
  query?: Record<string, string | number | undefined | null>;
};

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return base;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value));
    }
  });
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const pendingReads = new Map<string, Promise<unknown>>();

export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, token: tokenOverride, query, timeoutMs = 8_000 } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (Platform.OS === 'android') {
    headers['X-Ixoya-Client'] = 'android';
  }

  const token = auth ? tokenOverride ?? await getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  const url = buildUrl(path, query);
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  if (multipart) delete headers['Content-Type'];
  const payloadBody = multipart ? body : body !== undefined ? JSON.stringify(body) : undefined;
  if (method !== 'GET' || body !== undefined) {
    return performRequest<T>(url, method, headers, token, payloadBody, multipart, timeoutMs);
  }

  const key = JSON.stringify([url, token, timeoutMs]);
  const pending = pendingReads.get(key);
  if (pending) return pending as Promise<T>;
  const request = performRequest<T>(url, method, headers, token, payloadBody, multipart, timeoutMs);
  pendingReads.set(key, request);
  try {
    return await request;
  } finally {
    pendingReads.delete(key);
  }
}

async function performRequest<T>(
  url: string,
  method: string,
  headers: Record<string, string>,
  token: string | null,
  payloadBody: string | FormData | undefined,
  multipart: boolean,
  timeoutMs: number,
): Promise<T> {
  // Share one deadline across retries. Never retry writes such as wallet or message actions.
  const deadline = Date.now() + timeoutMs;
  const retryDelay = (attempt: number) => 180 * 2 ** (attempt - 1);
  const idempotent = method === 'GET' || method === 'HEAD';
  const maxAttempts = idempotent ? 3 : 1;
  let response: Pick<Response, 'ok' | 'status'> | null = null;
  let responseText = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const send = multipart && Platform.OS !== 'web' ? expoFetch : fetch;
      const result = await send(url, {
        method,
        headers,
        body: payloadBody,
        signal: controller.signal,
      });
      handleMemberUnauthorized(result.status, token);
      // Retry transient gateway failures on safe reads only.
      if (idempotent && [408, 502, 503, 504].includes(result.status) && attempt < maxAttempts && Date.now() + retryDelay(attempt) < deadline) {
        await sleep(retryDelay(attempt));
        continue;
      }
      responseText = method === 'HEAD' ? '' : await result.text();
      response = result;
      break;
    } catch {
      if (attempt < maxAttempts && idempotent && Date.now() + retryDelay(attempt) < deadline) {
        await sleep(retryDelay(attempt));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!response) {
    throw new ApiError('Could not connect to Ixoya.', 0);
  }

  const data = method === 'HEAD' ? null : parseApiBody(responseText, response.status);

  if (!response.ok) {
    const payload = data as {
      message?: string;
      errors?: Record<string, string[]>;
      code?: string;
      action?: string;
      partnerPays?: boolean;
      lowCoins?: boolean;
      balance?: number;
      needed?: number;
    } | null;
    throw new ApiError(
      typeof payload?.message === 'string' ? payload.message : 'The request could not be completed.',
      response.status,
      payload?.errors,
      payload?.code,
      payload?.action,
      {
        partnerPays: payload?.partnerPays,
        lowCoins: payload?.lowCoins,
        balance: payload?.balance,
        needed: payload?.needed,
      },
    );
  }

  return data as T;
}
