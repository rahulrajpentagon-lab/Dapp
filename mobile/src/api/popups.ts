import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './client';

export type PopupType =
  | 'general'
  | 'app_update'
  | 'maintenance'
  | 'promotional'
  | 'wallet_recharge'
  | 'new_feature'
  | 'referral'
  | 'safety'
  | 'custom';

export type PopupFrequency =
  | 'once'
  | 'every_open'
  | 'once_per_day'
  | 'once_per_session'
  | 'until_action'
  | 'after_hours';

export type PopupButtonAction =
  | 'close'
  | 'later'
  | 'external_url'
  | 'play_store'
  | 'app_store'
  | 'update'
  | 'route';

export type PopupButtonStyle = 'primary' | 'secondary' | 'outline' | 'danger' | 'link';

export type PopupButton = {
  text: string;
  style: PopupButtonStyle;
  color?: string | null;
  action: PopupButtonAction;
  url?: string | null;
  route?: string | null;
};

export type PopupDesign = {
  bgColor?: string | null;
  titleColor?: string | null;
  bodyColor?: string | null;
  size: 'small' | 'medium' | 'large';
  displayStyle: 'center' | 'bottom_sheet' | 'banner';
  showClose: boolean;
  rounded: boolean;
  autoCloseSeconds?: number | null;
  mandatory: boolean;
};

export type AppPopup = {
  id: number;
  type?: PopupType | string;
  title: string;
  body: string;
  imageUrl?: string | null;
  buttons?: PopupButton[];
  design?: Partial<PopupDesign>;
  mandatory?: boolean;
  priority?: number;
  startsAt?: string;
  endsAt?: string;
  frequency?: PopupFrequency | string;
  frequencyValue?: number | null;
  /** app_update only */
  releaseNotes?: string | null;
  androidUrl?: string | null;
  iosUrl?: string | null;
  latestVersion?: string | null;
  minVersion?: string | null;
};

/** Installed app version (app.json `version`). */
export function currentAppVersion(): string | null {
  return Constants.expoConfig?.version ?? null;
}

/** Compare dotted versions numerically; returns -1, 0 or 1. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

/** App-update popups are hidden once this build is at or above the latest/minimum version. */
export function isPopupRelevant(popup: AppPopup, version = currentAppVersion()): boolean {
  if (popup.type !== 'app_update' || !version) return true;
  const target = popup.latestVersion || popup.minVersion;
  if (!target) return true;
  return compareVersions(version, target) < 0;
}

/** Mandatory by design, or an update popup for a build below the minimum supported version. */
export function isPopupMandatory(popup: AppPopup, version = currentAppVersion()): boolean {
  if (popup.mandatory || popup.design?.mandatory) return true;
  if (popup.type === 'app_update' && popup.minVersion && version) {
    return compareVersions(version, popup.minVersion) < 0;
  }
  return false;
}

/** Server already filters audience, targeting, schedule, frequency and update relevance. */
export async function fetchActivePopup() {
  return api<{
    notifications: AppPopup[];
    notification: AppPopup | null;
  }>('/popups/active', {
    query: {
      platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
      appVersion: currentAppVersion(),
    },
  });
}

export async function dismissPopup(id: number) {
  return api<{ ok: boolean }>(`/popups/${id}/dismiss`, { method: 'POST' });
}

/** Button click analytics; also marks "until action" popups as handled. */
export async function trackPopupClick(id: number) {
  return api<{ ok: boolean; clicksCount?: number }>(`/popups/${id}/click`, { method: 'POST' });
}
