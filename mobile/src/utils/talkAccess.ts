import type { UserProfile } from '../types';

export type TalkAction = 'chat' | 'chat-image' | 'call' | 'video';

export type TalkPlanKey = 'chat' | 'audio' | 'video-open' | 'coins';

export type CoinRates = {
  packCoins: number;
  packPriceInr: number;
  coinPriceInr?: number;
  rupeesPerCoin?: number;
  messageCoins: number;
  imageMessageCoins?: number;
  audioCoinsPerMin: number;
  videoMaskCoinsPerMin: number;
  videoOpenCoinsPerMin: number;
  audioCoinsPerSec?: number;
  videoMaskCoinsPerSec?: number;
  videoOpenCoinsPerSec?: number;
  messagePriceInr?: number;
  imageMessagePriceInr?: number;
  audioPricePerMinInr?: number;
  videoMaskPricePerMinInr?: number;
  videoOpenPricePerMinInr?: number;
  lowCoinThreshold?: number;
  lowBalance?: {
    enabled?: boolean;
    thresholdInr?: number;
    title?: string;
    message?: string;
    cooldownSeconds?: number;
  };
};

export const DEFAULT_COIN_RATES: CoinRates = {
  packCoins: 49,
  packPriceInr: 49,
  coinPriceInr: 1,
  rupeesPerCoin: 1,
  messageCoins: 1,
  imageMessageCoins: 3,
  audioCoinsPerMin: 10,
  videoMaskCoinsPerMin: 20,
  videoOpenCoinsPerMin: 30,
  audioCoinsPerSec: 10 / 60,
  videoMaskCoinsPerSec: 20 / 60,
  videoOpenCoinsPerSec: 30 / 60,
  messagePriceInr: 1,
  imageMessagePriceInr: 3,
  audioPricePerMinInr: 10,
  videoMaskPricePerMinInr: 20,
  videoOpenPricePerMinInr: 30,
};

export function coinBalance(user: UserProfile | null | undefined): number {
  return Number(user?.coins ?? 0);
}

export function neededCoins(action: TalkAction, rates: CoinRates = DEFAULT_COIN_RATES): number {
  if (action === 'chat') return rates.messageCoins;
  if (action === 'chat-image') return rates.imageMessageCoins ?? 3;
  if (action === 'call') return (rates.audioCoinsPerSec ?? rates.audioCoinsPerMin / 60) * 10;
  return (rates.videoOpenCoinsPerSec ?? rates.videoOpenCoinsPerMin / 60) * 10;
}

/**
 * Women always chat/call free (they can dial; man pays to talk).
 * Men need enough coins for the action.
 */
export function manCanAccess(
  user: UserProfile | null | undefined,
  action: TalkAction,
  rates: CoinRates = DEFAULT_COIN_RATES,
): boolean {
  if (!user) return false;
  if (user.gender !== 'Man') return true;
  return coinBalance(user) + 0.0001 >= neededCoins(action, rates);
}
