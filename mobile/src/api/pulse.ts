import type { SupportChatSummary } from './support';
import { api } from './client';
import type { CallSession } from './calls';
import type { AppNotification } from '../types';

export type PulseData = {
  stats?: {
    unread?: number;
    unreadMessages?: number;
    todayEarningsInr?: number;
  };
  notifications?: AppNotification[];
  incomingCalls?: CallSession[];
  coins?: number;
  supportChat?: SupportChatSummary;
};

export async function fetchPulse() {
  return api<PulseData>('/pulse');
}
