import { isApiError } from '../api/client';

let visible = false;
let lastShownAt = 0;
const listeners = new Set<() => void>();
const COOLDOWN_MS = 90_000;

export function subscribeAppFailure(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function hasAppFailure() {
  return visible;
}

export function setAppFailure(next: boolean) {
  if (visible === next) return;
  visible = next;
  if (next) lastShownAt = Date.now();
  listeners.forEach(listener => listener());
}

/** True for hard failures that may warrant a global recovery prompt. */
export function isRecoverableAppFailure(cause: unknown): boolean {
  if (isApiError(cause)) {
    if (cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 429) {
      return false;
    }
    return cause.status === 0 || cause.status >= 500 || cause.status === 408 || cause.status === 429;
  }
  return true;
}

/**
 * Show the global recovery modal for startup/connectivity failures only.
 * Cooldown prevents repeated Retry loops from the same blip.
 */
export function reportAppFailure(cause: unknown): boolean {
  if (!isRecoverableAppFailure(cause)) return false;
  if (visible) return true;
  if (Date.now() - lastShownAt < COOLDOWN_MS) return false;
  setAppFailure(true);
  return true;
}

/** Inline/toast message helper — never opens the global Retry modal. */
export function appErrorMessage(cause: unknown, fallback: string) {
  if (isApiError(cause) && cause.message) return cause.message;
  return fallback;
}
