import { api } from './client';
import type { DashboardData } from '../types';

export async function fetchDashboard() {
  return api<DashboardData>('/dashboard');
}
