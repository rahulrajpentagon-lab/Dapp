import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { ApiError, api, getToken, isApiError } from './client';
import { compressPhotoToDataUrl } from './register';
import type { ChatMessage, ConversationSummary, TalkUsageSummary } from '../types';

type SendResult = {
  message: ChatMessage;
  reply?: ChatMessage;
  usage?: TalkUsageSummary | null;
  balance?: number;
  lowCoins?: boolean;
  coinsCharged?: number;
};

export type ChatPrivacySettings = {
  textTtlSeconds: number;
  imageViewTtlSeconds: number;
  voiceMaxSeconds?: number;
  privacyBannerSeconds?: number;
};

export type ChatThreadData = {
  id: number;
  profile?: import('../types').ProfileCard;
  messages: ChatMessage[];
  usage?: TalkUsageSummary | null;
  after?: number;
  /** Max id of my messages the peer has already read. */
  peerReadUpTo?: number;
  deletedIds?: number[];
  privacy?: ChatPrivacySettings;
};

type ChatList = { conversations: ConversationSummary[] };
let pendingChatList: { token: string; request: Promise<ChatList> } | undefined;

export async function fetchChats() {
  const token = await getToken();
  if (!token) throw new ApiError('Unauthenticated.', 401);
  if (pendingChatList?.token === token) return pendingChatList.request;

  const request = api<ChatList>('/chats', { token });
  pendingChatList = { token, request };
  try {
    return await request;
  } finally {
    if (pendingChatList?.request === request) pendingChatList = undefined;
  }
}

export async function fetchChat(id: number, opts?: { afterId?: number; lite?: boolean }) {
  const query: Record<string, string | number | undefined> = {};
  if (opts?.afterId && opts.afterId > 0) query.after = opts.afterId;
  if (opts?.lite) query.lite = 1;
  return api<{ conversation: ChatThreadData }>(`/chats/${id}`, { query });
}

export async function startChat(profileId: number, includeThread = false) {
  return api<{ conversationId: number; usage?: TalkUsageSummary | null; conversation?: ChatThreadData }>(
    `/chats/start/${profileId}`,
    { method: 'POST', query: { thread: includeThread ? 1 : undefined } },
  );
}

export async function sendMessage(chatId: number, body: string) {
  return api<SendResult>(`/chats/${chatId}/messages`, {
    method: 'POST',
    body: { body },
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return Buffer.from(binary, 'binary').toString('base64');
}

/** Read local/blob/file URIs into a data URL (works on Expo web + native). */
async function localUriToDataUrl(uri: string, fallbackMime: string): Promise<string> {
  if (uri.startsWith('data:')) {
    return uri;
  }

  if (
    uri.startsWith('blob:')
    || uri.startsWith('http://')
    || uri.startsWith('https://')
    || Platform.OS === 'web'
  ) {
    try {
      const response = await fetch(uri);
      if (!response.ok) {
        throw new Error(`Could not read media (${response.status}).`);
      }
      const blob = await response.blob();
      const mime = blob.type || fallbackMime;
      const buffer = await blob.arrayBuffer();
      return `data:${mime};base64,${arrayBufferToBase64(buffer)}`;
    } catch (error) {
      if (Platform.OS === 'web') {
        throw error;
      }
      /* fall through to FileSystem on native */
    }
  }

  const FileSystem = await import('expo-file-system/legacy');
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:${fallbackMime};base64,${base64}`;
}

/**
 * Fast chat image upload. Prefer compressed JSON base64 (reliable on Expo web).
 * Native also tries multipart when a real file handle exists.
 */
export async function sendImageMessage(
  chatId: number,
  uri: string,
  opts?: { caption?: string; mimeType?: string; fileName?: string },
) {
  const token = await getToken();
  if (!token) throw new ApiError('Unauthenticated.', 401);

  const caption = opts?.caption?.trim() || '';

  // Compress first so uploads stay under PHP/JSON limits and web blobs become data URLs.
  let imageBase64 = await compressPhotoToDataUrl(uri);
  if (!imageBase64.startsWith('data:image/')) {
    imageBase64 = await localUriToDataUrl(uri, opts?.mimeType || 'image/jpeg');
  }
  if (!imageBase64.startsWith('data:')) {
    throw new ApiError('Could not read this photo. Try another image.', 422);
  }

  if (Platform.OS !== 'web') {
    try {
      const file = new File(uri);
      if (file.exists && (file.size ?? 0) > 0) {
        const form = new FormData();
        form.append('image', file);
        if (caption) {
          form.append('caption', caption);
        }

        const data = await api<SendResult>(`/chats/${chatId}/messages/image`, {
          method: 'POST',
          token,
          timeoutMs: 45_000,
          body: form,
        });

        if (data?.message && typeof data.message === 'object') {
          return data;
        }
      }
    } catch (error) {
      // Fall through to JSON base64 for transport/size issues; rethrow coin/auth denials.
      if (isApiError(error) && [401, 402, 403].includes(error.status)) {
        throw error;
      }
      if (isApiError(error) && error.code === 'insufficient_coins') {
        throw error;
      }
      if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 413 && error.status !== 422) {
        throw error;
      }
    }
  }

  const data = await api<SendResult>(`/chats/${chatId}/messages/image`, {
    method: 'POST',
    token,
    timeoutMs: 45_000,
    body: {
      imageBase64,
      caption,
    },
  });

  if (!data?.message || typeof data.message !== 'object') {
    throw new ApiError('Could not send image.', 500);
  }

  return data;
}

export async function viewChatImage(chatId: number, messageId: number) {
  return api<{
    message: ChatMessage;
    url: string | null;
    expiresAt: string | null;
    imageViewTtlSeconds?: number;
  }>(`/chats/${chatId}/messages/${messageId}/view-image`, {
    method: 'POST',
  });
}

export async function sendVoiceMessage(
  chatId: number,
  uri: string,
  opts?: { durationMs?: number; mimeType?: string },
) {
  const token = await getToken();
  if (!token) throw new ApiError('Unauthenticated.', 401);

  const mime = opts?.mimeType
    || (Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a');
  const audioBase64 = await localUriToDataUrl(uri, mime);

  if (!audioBase64.startsWith('data:')) {
    throw new ApiError('Could not read this voice note. Try recording again.', 422);
  }

  const data = await api<SendResult>(`/chats/${chatId}/messages/voice`, {
    method: 'POST',
    token,
    timeoutMs: 30_000,
    body: {
      audioBase64,
      durationMs: opts?.durationMs ?? 0,
      mimeType: mime,
    },
  });

  if (!data?.message || typeof data.message !== 'object') {
    throw new ApiError('Could not send voice note.', 500);
  }

  return data;
}

export async function markVoicePlayed(chatId: number, messageId: number) {
  return api<{ message?: ChatMessage; deleted?: boolean; messageId?: number }>(`/chats/${chatId}/messages/${messageId}/voice-played`, {
    method: 'POST',
  });
}

export async function deleteMessageForEveryone(chatId: number, messageId: number) {
  return api<{ message: string; id: number }>(`/chats/${chatId}/messages/${messageId}`, {
    method: 'DELETE',
  });
}

/** Hide this chat from the caller's inbox only. */
export async function deleteChat(chatId: number) {
  return api<{ message: string; id: number }>(`/chats/${chatId}`, {
    method: 'DELETE',
  });
}
