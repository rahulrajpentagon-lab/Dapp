import { api } from './client';
import type { UserProfile } from '../types';
import { setLowBalanceConfig } from '../utils/coinAlerts';
import type { CoinRates } from '../utils/talkAccess';

export type TalkPlan = {
  key: string;
  label: string;
  price: number;
};

export type CoinPack = {
  key: string;
  coins: number;
  price: number;
  currency?: string;
  label: string;
  hint?: string;
  badge?: string | null;
  playProductId?: string;
};

export type TalkPlansResponse = {
  talkPlans: TalkPlan[];
  coinPacks: CoinPack[];
  rates: CoinRates;
  balance: number;
  access: { chat: boolean; call: boolean; video: boolean };
  payments?: {
    provider: 'cashfree' | 'demo' | string;
    environment: string;
  };
};

export type PurchaseStartResponse = {
  message: string;
  demo: boolean;
  provider?: string;
  environment?: string;
  paymentId: number;
  orderId?: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amountPaise?: number;
  currency?: string;
  customer?: { name?: string; email?: string };
  paymentSessionId?: string;
  checkoutUrl?: string;
  price: number;
  coins?: number;
  coinsAdded?: number;
  balance?: number;
  status?: string;
  credited?: boolean;
  user?: UserProfile;
  rates?: CoinRates;
};

export type PurchaseConfirmResponse = {
  message: string;
  demo: boolean;
  provider?: string;
  status: string;
  orderStatus?: string;
  walletCredited?: boolean;
  credited: boolean;
  coinsAdded: number;
  price: number;
  balance: number;
  paymentId: number;
  orderId?: string;
  user: UserProfile;
  rates: CoinRates;
};

export type WalletRecharge = {
  id: number;
  amount: number;
  currency: string;
  status: 'pending' | 'processing' | 'successful' | 'failed' | 'refunded' | 'partially_refunded';
  walletCredited: boolean;
  createdAt: string | null;
};

export function fetchWalletRecharges() {
  return api<{ recharges: WalletRecharge[] }>('/wallet/recharges');
}

const CACHE_TTL_MS = 60_000;

type CacheEntry = { at: number; data: TalkPlansResponse };

let memoryCache: CacheEntry | null = null;
let inflight: Promise<TalkPlansResponse> | null = null;

export async function fetchTalkPlans() {
  return api<TalkPlansResponse>('/talk-plans', { auth: true });
}

function peekTalkPlans(): TalkPlansResponse | null {
  if (memoryCache && Date.now() - memoryCache.at < CACHE_TTL_MS) return memoryCache.data;
  return memoryCache?.data ?? null;
}

async function fetchTalkPlansCachedImpl(force = false): Promise<TalkPlansResponse> {
  if (!force && memoryCache && Date.now() - memoryCache.at < CACHE_TTL_MS) {
    return memoryCache.data;
  }
  if (inflight) return inflight;

  inflight = fetchTalkPlans()
    .then((data) => {
      const lowBalance = (data.rates as CoinRates & { lowBalance?: Parameters<typeof setLowBalanceConfig>[0] })
        ?.lowBalance;
      if (lowBalance) {
        setLowBalanceConfig(lowBalance);
      }
      memoryCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}

export const fetchTalkPlansCached = Object.assign(fetchTalkPlansCachedImpl, {
  peek: peekTalkPlans,
  invalidate: () => {
    memoryCache = null;
  },
});

export async function purchaseTalkPlan(plan: string) {
  return purchaseCoinPack(plan);
}

export async function purchaseCoinPack(pack: string, returnPath = '/app/pay') {
  return api<PurchaseStartResponse>('/talk-plans/purchase', {
    method: 'POST',
    body: { pack, returnPath },
  });
}

export async function confirmCoinPurchase(
  orderId: string,
  razorpay?: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  },
) {
  return api<PurchaseConfirmResponse>('/talk-plans/purchase/confirm', {
    method: 'POST',
    body: { orderId, ...razorpay },
  });
}

