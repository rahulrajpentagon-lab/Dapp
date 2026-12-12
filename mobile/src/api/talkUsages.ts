import { api } from './client';
import type { TalkUsageSummary } from '../types';

export async function fetchTalkUsages() {
  return api<{
    totals: {
      chats: number;
      audioCalls: number;
      videoCalls: number;
      messagesSent: number;
      totalCallSeconds: number;
      totalPaid: number;
    };
    usages: TalkUsageSummary[];
    payments: {
      id: number;
      planKey: string;
      amount: number;
      currency: string;
      demo: boolean;
      status: string;
      createdAt?: string;
    }[];
    wallet?: { balanceInr: number; currency: string };
    transactions?: { id: string; type: string; amountInr: number; balanceAfterInr: number; currency: string; createdAt?: string }[];
  }>('/talk-usages');
}

export async function endChatUsage(usageId: number) {
  return api<{ message: string; usage: TalkUsageSummary }>(`/talk-usages/chat/${usageId}/end`, {
    method: 'POST',
  });
}
