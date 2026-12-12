import type { useAgoraWebCall as useWebCall } from './useAgoraWebCall';

const inactiveWebCall: ReturnType<typeof useWebCall> = {
  setLocalEnabled: async () => undefined,
  stopAll: () => undefined,
  unlockAudio: () => undefined,
};

// Native calls use the native Agora engine and don't need the browser SDK.
export const useAgoraWebCall: typeof useWebCall = () => inactiveWebCall;
