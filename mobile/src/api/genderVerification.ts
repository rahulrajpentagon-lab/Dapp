import { api, ApiError } from './client';
import { File } from 'expo-file-system';

export type GenderVerificationPrompt = {
  requestId: number;
  campaignId: number;
  source: string;
  sourceLabel: string;
  title: string;
  description: string;
  mandatory: boolean;
  frequency: string;
};

export type GenderVerificationPending = {
  verified: boolean;
  pendingSubmission: boolean;
  pendingSubmissionId?: number | null;
  adminRequest: GenderVerificationPrompt | null;
  shouldOpenVerification: boolean;
  adminInitiatedEnabled: boolean;
};

export type GenderVerificationChallenge = {
  challengeId: string;
  digits: number[];
  cameraPreviewVisibility?: number;
  source?: string;
};

export async function fetchGenderVerificationPending() {
  return api<GenderVerificationPending>('/verification/pending');
}

export async function startGenderVerificationChallenge(purpose: 'admin' | 'withdrawal' = 'admin') {
  try {
    return await api<GenderVerificationChallenge>('/verification/challenge', {
      method: 'POST',
      body: { purpose },
      timeoutMs: 20000,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 0) {
      throw new Error('Could not connect to start verification. Check your internet connection and retry.');
    }
    throw error;
  }
}

export async function submitGenderVerification(
  challenge: GenderVerificationChallenge,
  uri: string,
  purpose: 'admin' | 'withdrawal' = 'admin',
) {
  const video = new File(uri);
  if (!video.exists || !video.size) {
    throw new Error('The recording could not be read. Record it again.');
  }
  const body = new FormData();
  body.append('challengeId', challenge.challengeId);
  body.append('digits', challenge.digits.join(''));
  body.append('purpose', purpose);
  body.append('video', video);
  const upload = () => api<{ message: string }>('/verification/submit', {
    method: 'POST',
    body,
    timeoutMs: 60000,
  });
  try {
    return await upload();
  } catch (error) {
    if (error instanceof ApiError && error.status === 0) {
      return upload();
    }
    throw error;
  }
}
