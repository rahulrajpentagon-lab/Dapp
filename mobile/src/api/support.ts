import { api } from './client';

export type SupportChatSummary = {
  enabled: boolean;
  name: string;
  icon: 'headset' | 'chatbubbles' | 'help-circle';
  online: boolean;
  id: number | null;
  unread: number;
  preview: string | null;
  attachments: ('image' | 'voice')[];
  maxAttachmentMb: number;
  retentionDays: number;
};

export type SupportChatMessage = {
  id: number;
  author: 'user' | 'admin' | 'system';
  text: string | null;
  kind: 'image' | 'voice' | null;
  mime: string | null;
  attachment: string | null;
  createdAt: string | null;
};

export type SupportChatThread = {
  messages: SupportChatMessage[];
  support: SupportChatSummary;
  status: string;
  hasOlder: boolean;
  hasNewer: boolean;
  adminReadId: number;
  typing: boolean;
};

export const startSupportChat = () => api<{ id: number }>('/support/chat', { method: 'POST' });
export const fetchSupportChat = (id: number, query?: { after?: number; before?: number }) =>
  api<SupportChatThread>('/support/chat/' + id, { query });
export const sendSupportChat = (id: number, body: FormData | { text: string; requestId: string }) =>
  api<{ message: SupportChatMessage }>('/support/chat/' + id + '/messages', { method: 'POST', body, timeoutMs: 25_000 });
export const markSupportChatRead = (id: number, through: number) =>
  api('/support/chat/' + id + '/read', { method: 'POST', body: { through } });
export const signalSupportChatTyping = (id: number) =>
  api('/support/chat/' + id + '/typing', { method: 'POST' });

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'awaiting_user'
  | 'resolved'
  | 'closed';

export type SupportTicketReply = {
  id: number;
  authorType: string;
  body?: string | null;
  statusFrom?: string | null;
  statusTo?: string | null;
  statusToLabel?: string | null;
  createdAt?: string | null;
};

export type SupportTicket = {
  id: number;
  reference: string;
  email: string;
  subject: string;
  description: string;
  status: SupportTicketStatus | string;
  statusLabel: string;
  adminResponse?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  replies?: SupportTicketReply[];
};

export async function fetchSupportTickets() {
  return api<{ tickets: SupportTicket[]; total: number }>('/support/tickets');
}

export async function fetchSupportTicket(id: number) {
  return api<{ ticket: SupportTicket }>(`/support/tickets/${id}`);
}

export async function createSupportTicket(payload: {
  email: string;
  subject: string;
  description: string;
}) {
  return api<{ message: string; reference: string; ticket: SupportTicket }>('/support/tickets', {
    method: 'POST',
    body: payload,
  });
}

export async function replySupportTicket(id: number, body: string) {
  return api<{ message: string; ticket: SupportTicket }>(`/support/tickets/${id}/replies`, {
    method: 'POST',
    body: { body },
  });
}
