import { api } from './client';
import type { AppNotification } from '../types';

export async function fetchNotifications() {
  return api<{ notifications: AppNotification[]; unread?: number }>('/notifications');
}

export async function markNotificationRead(id: number) {
  return api<{ message: string; unread: number; notification: { id: number; read: boolean } }>(
    `/notifications/${id}/read`,
    { method: 'POST' },
  );
}

export async function markAllNotificationsRead() {
  return api<{ message: string; unread?: number }>('/notifications/read-all', { method: 'POST' });
}
