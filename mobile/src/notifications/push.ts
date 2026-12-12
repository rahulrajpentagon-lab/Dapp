import { Platform } from 'react-native';
import { api, getToken } from '../api/client';
import { isExpoGo } from '../utils/runtime';

type NotificationsModule = typeof import('expo-notifications');
type DeviceModule = typeof import('expo-device');
type ConstantsModule = typeof import('expo-constants').default;

let notifications: NotificationsModule | null = null;
let device: DeviceModule | null = null;
let constants: ConstantsModule | null = null;
let channelsReady = false;
let handlerReady = false;
let registrationQueue = Promise.resolve();
let registration: { session: string } | null = null;

function loadNotifications(): NotificationsModule | null {
  if (notifications) return notifications;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    notifications = require('expo-notifications') as NotificationsModule;
    return notifications;
  } catch {
    return null;
  }
}

function loadDevice(): DeviceModule | null {
  if (device) return device;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    device = require('expo-device') as DeviceModule;
    return device;
  } catch {
    return null;
  }
}

function loadConstants(): ConstantsModule | null {
  if (constants) return constants;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    constants = (require('expo-constants') as typeof import('expo-constants')).default;
    return constants;
  } catch {
    return null;
  }
}

function ensureHandler() {
  if (handlerReady) return;
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
    handlerReady = true;
  } catch {
    /* Expo Go / incomplete native module */
  }
}

async function ensureAndroidChannels() {
  if (Platform.OS !== 'android' || channelsReady) return;
  // Expo Go's channel manager NPE's — skip until a real native build.
  if (isExpoGo()) {
    channelsReady = true;
    return;
  }

  const Notifications = loadNotifications();
  if (!Notifications?.setNotificationChannelAsync) return;

  try {
    // Keep the legacy ID for currently deployed API sends during rollout.
    await Notifications.setNotificationChannelAsync('calls', {
      name: 'Incoming calls',
      importance: Notifications.AndroidImportance?.HIGH ?? 4,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
    await Notifications.setNotificationChannelAsync('incoming_calls_v2', {
      name: 'Incoming calls',
      importance: Notifications.AndroidImportance?.HIGH ?? 4,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: Notifications.AndroidImportance?.DEFAULT ?? 3,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General',
      importance: Notifications.AndroidImportance?.DEFAULT ?? 3,
    });
  } catch {
    // Never crash the app if the native channel manager is unavailable.
  } finally {
    channelsReady = true;
  }
}

/** Ask permission and return an Expo push token, or null if unavailable. */
export async function getExpoPushToken(): Promise<string | null> {
  if (Platform.OS === 'web' || isExpoGo()) return null;
  try {
    ensureHandler();
    const Notifications = loadNotifications();
    const Device = loadDevice();
    const Constants = loadConstants();
    if (!Notifications || !Device?.isDevice) return null;

    await ensureAndroidChannels();

    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') return null;

    const projectId =
      Constants?.easConfig?.projectId ??
      (Constants?.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;

    try {
      const token = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      );
      return token.data || null;
    } catch {
      try {
        const token = await Notifications.getExpoPushTokenAsync();
        return token.data || null;
      } catch {
        return null;
      }
    }
  } catch {
    return null;
  }
}

export function registerPushTokenWithServer(session: string): void {
  if (registration?.session === session) return;
  const attempt = { session };
  registration = attempt;
  void getExpoPushToken().then((token) => {
    if (!token || registration !== attempt) return;
    registrationQueue = registrationQueue.then(async () => {
      if (await getToken() !== session || registration !== attempt) return;
      await api('/notifications/push-token', {
        method: 'POST',
        token: session,
        body: { token },
      });
    }).catch(() => undefined);
    return registrationQueue;
  }).finally(() => {
    if (registration === attempt) registration = null;
  });
}

export function clearPushTokenOnServer(session: string): Promise<void> {
  if (registration?.session === session) registration = null;
  registrationQueue = registrationQueue.then(async () => {
    await api('/notifications/push-token', {
      method: 'POST',
      token: session,
      body: { token: null },
    });
  }).catch(() => undefined);
  return registrationQueue;
}

export type PushNavTarget =
  | { type: 'call'; profileId: number; kind: 'audio' | 'video'; sessionId: number }
  | { type: 'chat'; conversationId: number }
  | { type: 'support'; id: number }
  | { type: 'wallet' }
  | null;

export function parsePushData(data: Record<string, unknown> | undefined): PushNavTarget {
  if (!data) return null;
  const type = String(data.type || '');
  if (type === 'wallet_recharge') return { type: 'wallet' };
  if (type === 'call' || type === 'video_call') {
    const profileId = Number(data.profileId || 0);
    const sessionId = Number(data.sessionId || 0);
    const kind = data.kind === 'video' || type === 'video_call' ? 'video' : 'audio';
    if (profileId && sessionId) return { type: 'call', profileId, kind, sessionId };
  }
  if (type === 'message') {
    const conversationId = Number(data.conversationId || 0);
    if (conversationId) return { type: 'chat', conversationId };
  }
  const href = String(data.href || '');
  const support = href.match(/\/support\/chat\/(\d+)/);
  if (support) return { type: 'support', id: Number(support[1]) };
  const callMatch = href.match(/\/call\/(\d+).*[?&]session=(\d+)/);
  if (callMatch) {
    const kind = /[?&]kind=video/.test(href) ? 'video' : 'audio';
    return {
      type: 'call',
      profileId: Number(callMatch[1]),
      kind,
      sessionId: Number(callMatch[2]),
    };
  }
  const chatMatch = href.match(/\/chats\/(\d+)/);
  if (chatMatch) {
    return { type: 'chat', conversationId: Number(chatMatch[1]) };
  }
  return null;
}

export function addNotificationResponseListener(
  listener: (data: Record<string, unknown> | undefined) => void,
): (() => void) | null {
  try {
    ensureHandler();
    const Notifications = loadNotifications();
    if (!Notifications?.addNotificationResponseReceivedListener) return null;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      listener(response.notification.request.content.data as Record<string, unknown> | undefined);
    });
    return () => {
      try {
        sub.remove();
      } catch {
        /* ignore */
      }
    };
  } catch {
    return null;
  }
}

export async function getLastNotificationResponseData(): Promise<
  Record<string, unknown> | undefined
> {
  try {
    ensureHandler();
    const Notifications = loadNotifications();
    if (!Notifications?.getLastNotificationResponseAsync) return undefined;
    const response = await Notifications.getLastNotificationResponseAsync();
    return response?.notification.request.content.data as Record<string, unknown> | undefined;
  } catch {
    return undefined;
  }
}
