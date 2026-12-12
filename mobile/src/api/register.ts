import { api, ApiError } from './client';
import type { RegisterMeta, UserProfile } from '../types';

export type RegisterPayload = {
  phoneCode: string;
  phone: string;
  dob: string;
  gender: 'Woman' | 'Man';
  displayName: string;
  country: string;
  state?: string;
  district?: string;
  city?: string;
  languages: string[];
  education: string;
  occupation: string;
  maritalStatus?: string;
  bio: string;
  interests: string[];
  ageMin: number;
  ageMax: number;
  distance: number;
  prefLanguages?: string[];
  prefEducation?: string;
  prefMarital?: string;
  chat?: boolean;
  voice?: boolean;
  video?: boolean;
  videoStyle?: string | null;
  photos: string[];
  /** When true, server assigns a gender placeholder avatar. */
  usePlaceholderPhotos?: boolean;
  termsAccepted: boolean;
  earningJoined?: boolean;
  legalName?: string;
  bankName?: string;
  accountNumber?: string;
  ifsc?: string;
  bankPhone?: string | null;
  maskOn?: boolean;
  /** Normalized face oval (0–1) used when maskOn is true (photo 0 / legacy). */
  maskLayout?: { cx: number; cy: number; scale: number } | null;
  /** Per-photo mask ovals (0–1) when multiple photos are masked. */
  maskLayouts?: { cx: number; cy: number; scale: number }[] | null;
  talkPlan?: string | null;
};

export async function fetchRegisterMeta() {
  return api<RegisterMeta>('/register/meta', { auth: false });
}

export async function completeRegistration(
  payload: RegisterPayload,
  bearerToken?: string | null,
) {
  return api<{ message: string; user: UserProfile }>('/register/complete', {
    method: 'POST',
    body: payload,
    token: bearerToken,
    timeoutMs: 20_000,
  });
}

/** Compress any local/data/http photo to a small JPEG data URL (same path the website uses). */
export async function compressPhotoToDataUrl(source: string): Promise<string> {
  if (source.startsWith('data:image/') && source.length < 350_000) {
    return source;
  }

  try {
    const ImageManipulator = await import('expo-image-manipulator');
    const FileSystem = await import('expo-file-system/legacy');
    let uri = source;

    if (source.startsWith('data:image/')) {
      const match = source.match(/^data:([^;]+);base64,(.+)$/s);
      if (!match || !FileSystem.cacheDirectory) return source;
      const ext = match[1].includes('png') ? 'png' : 'jpg';
      const suffix = Math.random().toString(36).slice(2);
      uri = `${FileSystem.cacheDirectory}pre-upload-${Date.now()}-${suffix}.${ext}`;
      await FileSystem.writeAsStringAsync(uri, match[2], {
        encoding: FileSystem.EncodingType.Base64,
      });
    }

    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 720 } }],
      {
        compress: 0.65,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );

    if (result.base64) {
      return `data:image/jpeg;base64,${result.base64}`;
    }
    if (result.uri && FileSystem.cacheDirectory) {
      const b64 = await FileSystem.readAsStringAsync(result.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:image/jpeg;base64,${b64}`;
    }
  } catch {
    /* fall through */
  }

  return source;
}

/** Upload one photo as JSON base64 (reliable on Expo Go / Android; matches website payload style). */
export async function uploadRegisterPhoto(
  source: string,
  index: number,
  bearerToken?: string | null,
) {
  const photoBase64 = await compressPhotoToDataUrl(source);
  const data = await api<{ message: string; path: string; url: string | null }>('/register/photos', {
    method: 'POST',
    token: bearerToken,
    body: { index, photoBase64 },
    timeoutMs: 12_000,
  });
  if (!data?.path) throw new ApiError('Photo upload did not return a file.', 500);
  return data;
}

/**
 * Turn local data:/file: photos into server paths before /register/complete.
 * If the upload endpoint is unreachable, falls back to compressed data URLs
 * (same approach as the website register flow).
 */
export async function preparePhotosForSubmit(
  photos: string[],
  bearerToken?: string | null,
): Promise<{ paths: string[]; previewUrls: string[] }> {
  const prepared = await Promise.allSettled(photos.slice(0, 3).map(async (src, index) => {
    if (!src) return null;
    const local = src.startsWith('data:image/') || src.startsWith('file:') ||
      src.startsWith('content:') || src.startsWith('ph://');
    if (!local) {
      return { path: src, preview: src };
    }

    try {
      const uploaded = await uploadRegisterPhoto(src, index, bearerToken);
      return { path: uploaded.path, preview: uploaded.url || src };
    } catch (error) {
      if (error instanceof ApiError && (error.status === 0 || error.status === 404 || error.status >= 500)) {
        const compressed = await compressPhotoToDataUrl(src);
        return { path: compressed, preview: compressed };
      }
      throw error;
    }
  }));
  const photosToSave = prepared.flatMap((photo) => {
    if (photo.status === 'rejected') throw photo.reason;
    return photo.value ? [photo.value] : [];
  });
  return {
    paths: photosToSave.map((photo) => photo.path),
    previewUrls: photosToSave.map((photo) => photo.preview),
  };
}
