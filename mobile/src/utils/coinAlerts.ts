import type { ApiError } from '../api/client';
import type { TalkAction } from './talkAccess';

export type WalletPrompt = {
  title: string;
  message: string;
  balanceLabel?: string;
  primaryLabel?: string;
  onRecharge?: () => void;
  onContinue?: () => void;
};

export type LowBalanceConfig = {
  enabled: boolean;
  thresholdInr: number;
  title: string;
  message: string;
  cooldownSeconds: number;
};

type Nav = { navigate: (name: string, params?: Record<string, unknown>) => void };
type WalletListener = (prompt: WalletPrompt | null) => void;
const listeners = new Set<WalletListener>();

let lowBalanceConfig: LowBalanceConfig = {
  enabled: true,
  thresholdInr: 5,
  title: 'Your balance is low',
  message: 'You have ₹{balance} left. Top up now so your chats and calls are not interrupted.',
  cooldownSeconds: 300,
};

let lastSoftPromptAt = 0;

export function setLowBalanceConfig(next: Partial<LowBalanceConfig> | null | undefined) {
  if (!next) return;
  lowBalanceConfig = {
    enabled: next.enabled ?? lowBalanceConfig.enabled,
    thresholdInr: Number.isFinite(Number(next.thresholdInr))
      ? Math.max(0, Number(next.thresholdInr))
      : lowBalanceConfig.thresholdInr,
    title: (next.title || lowBalanceConfig.title).trim() || lowBalanceConfig.title,
    message: (next.message || lowBalanceConfig.message).trim() || lowBalanceConfig.message,
    cooldownSeconds: Number.isFinite(Number(next.cooldownSeconds))
      ? Math.max(0, Number(next.cooldownSeconds))
      : lowBalanceConfig.cooldownSeconds,
  };
}

export function getLowBalanceConfig(): LowBalanceConfig {
  return lowBalanceConfig;
}

export function subscribeWalletPrompt(listener: WalletListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function showWalletPrompt(prompt: WalletPrompt | null) {
  listeners.forEach((listener) => listener(prompt));
}

function formatMessage(template: string, balance: number, threshold: number): string {
  return template
    .replaceAll('{balance}', String(Math.max(0, Math.floor(balance))))
    .replaceAll('{threshold}', String(Math.max(0, Math.floor(threshold))));
}

function withinCooldown(): boolean {
  const cooldownMs = Math.max(0, lowBalanceConfig.cooldownSeconds) * 1000;
  if (cooldownMs <= 0) return false;
  return Date.now() - lastSoftPromptAt < cooldownMs;
}

function markPromptShown() {
  lastSoftPromptAt = Date.now();
}

function recharge(
  navigation: Nav,
  action: TalkAction,
  opts: {
    profileId?: number;
    profileName?: string;
    conversationId?: number;
  },
) {
  navigation.navigate('TalkPay', { action: action === 'chat-image' ? 'chat' : action, ...opts });
}

export function promptBeforePaidAction(
  balance: number,
  navigation: Nav,
  action: TalkAction,
  opts: { profileId?: number; profileName?: string; conversationId?: number },
  onContinue: () => void,
): boolean {
  if (!lowBalanceConfig.enabled) return false;
  if (balance > lowBalanceConfig.thresholdInr) return false;
  if (withinCooldown()) {
    if (balance > 0) {
      onContinue();
      return true;
    }
    return false;
  }
  markPromptShown();
  showWalletPrompt({
    title: lowBalanceConfig.title,
    message: formatMessage(lowBalanceConfig.message, balance, lowBalanceConfig.thresholdInr),
    balanceLabel: `Wallet: ₹${Math.max(0, Math.floor(balance))}`,
    primaryLabel: 'Recharge & Connect',
    onRecharge: () => recharge(navigation, action, opts),
    ...(balance > 0 ? { onContinue } : {}),
  });
  return true;
}

/** Show a consistent wallet prompt for server-side insufficient-balance errors. */
export function handleCoinError(
  e: ApiError,
  navigation: Nav,
  opts: {
    action?: TalkAction;
    profileId?: number;
    profileName?: string;
    conversationId?: number;
    autoNavigate?: boolean;
  } = {},
): boolean {
  if (e.status !== 402) return false;
  const partner = e.code === 'partner_insufficient_coins' || (e as { partnerPays?: boolean }).partnerPays;
  const cleanMessage = (message: string) => message.replace(/coins?/gi, 'wallet balance');
  const rawAction = (e.action as TalkAction) || opts.action || 'chat';
  const action = rawAction === 'chat-image' ? 'chat' : rawAction;
  showWalletPrompt({
    title: partner ? 'The other person needs a top up' : 'Top up your wallet',
    message: cleanMessage(
      e.message ||
        (partner
          ? 'The other person needs to top up before this call or chat can continue.'
          : 'Your wallet balance is not enough to continue. Top up and try again.'),
    ),
    primaryLabel: 'Recharge & Connect',
    ...(!partner ? { onRecharge: () => recharge(navigation, action, opts) } : {}),
  });
  return true;
}

/** Soft low-balance nudge after a successful paid action. */
export function maybeWarnLowCoins(
  lowCoins: boolean | undefined,
  navigation: Nav,
  balance?: number,
  opts: { profileId?: number; profileName?: string; conversationId?: number } = {},
): void {
  if (!lowBalanceConfig.enabled || !lowCoins) return;
  const wallet = Number(balance ?? Infinity);
  if (wallet > lowBalanceConfig.thresholdInr) return;
  if (withinCooldown()) return;
  markPromptShown();
  showWalletPrompt({
    title: lowBalanceConfig.title,
    message: formatMessage(lowBalanceConfig.message, wallet, lowBalanceConfig.thresholdInr),
    balanceLabel: `Wallet: ₹${Math.max(0, Math.floor(wallet))}`,
    primaryLabel: 'Recharge & Connect',
    onRecharge: () => recharge(navigation, 'chat', opts),
  });
}
