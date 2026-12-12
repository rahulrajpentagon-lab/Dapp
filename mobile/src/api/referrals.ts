import { api } from './client';

export type ReferralDashboard = {
  enabled: boolean;
  code: string | null;
  link: string | null;
  requiredEarningsInr: number;
  rewardAmountInr: number;
  message: string;
  stats: {
    total: number;
    pending: number;
    successful: number;
    totalEarningsInr: number;
    potentialPendingInr: number;
  };
  referrals: Array<{
    id: number;
    status: string;
    code: string;
    progressPct: number;
    requiredEarningsInr: number;
    rewardAmountInr: number;
    rewardedAt?: string | null;
    registeredAt?: string | null;
    rewardTransactionRef?: string | null;
  }>;
};

export async function fetchReferralDashboard() {
  return api<ReferralDashboard>('/referrals');
}
