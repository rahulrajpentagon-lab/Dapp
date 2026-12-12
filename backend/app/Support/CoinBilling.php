<?php

namespace App\Support;

use App\Models\AppSetting;
use App\Models\CallSession;
use App\Models\CoinTransaction;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\TalkPayment;
use App\Models\TalkUsage;
use App\Models\User;
use App\Models\WithdrawalRequest;
use App\Services\GenderVerificationService;
use App\Services\ReferralRewardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class CoinBilling
{
    public const LOW_BALANCE_DEFAULT_TITLE = 'Your balance is low';

    public const LOW_BALANCE_DEFAULT_MESSAGE = 'You have ₹{balance} left. Top up now so your chats and calls are not interrupted.';

    /** @var array<string, mixed>|null */
    private static ?array $ratesMemo = null;

    public static function rates(): array
    {
        if (self::$ratesMemo !== null) {
            return self::$ratesMemo;
        }

        $packCoins = AppSetting::getFloat('coin_pack_coins', 49);
        $packPrice = AppSetting::getFloat('coin_pack_price_inr', 49);
        $message = AppSetting::getFloat('message_coins', 10);
        $imageMessage = AppSetting::getFloat('image_message_coins', 3);
        $voiceMessageRaw = AppSetting::getValue('voice_message_coins', null);
        $voiceMessage = $voiceMessageRaw !== null && $voiceMessageRaw !== ''
            ? (float) $voiceMessageRaw
            : $message;

        // Prefer explicit per-second rates; fall back from per-minute legacy values.
        $audioSecRaw = AppSetting::getValue('audio_coins_per_sec', null);
        $openSecRaw = AppSetting::getValue('video_open_coins_per_sec', null);
        $maskSecRaw = AppSetting::getValue('video_mask_coins_per_sec', null);
        $audioMinLegacy = AppSetting::getFloat('audio_coins_per_min', 60);
        $openMinLegacy = AppSetting::getFloat('video_open_coins_per_min', 600);
        $maskMinLegacy = AppSetting::getFloat('video_mask_coins_per_min', 600);

        $audioSec = $audioSecRaw !== null && $audioSecRaw !== ''
            ? (float) $audioSecRaw
            : round($audioMinLegacy / 60, 4);
        $openSec = $openSecRaw !== null && $openSecRaw !== ''
            ? (float) $openSecRaw
            : round($openMinLegacy / 60, 4);
        $maskSec = $maskSecRaw !== null && $maskSecRaw !== ''
            ? (float) $maskSecRaw
            : round($maskMinLegacy / 60, 4);

        if ($audioSec <= 0) {
            $audioSec = 1.0;
        }
        if ($openSec <= 0) {
            $openSec = 10.0;
        }
        if ($maskSec <= 0) {
            $maskSec = 10.0;
        }

        $audioMin = round($audioSec * 60, 4);
        $openMin = round($openSec * 60, 4);
        $maskMin = round($maskSec * 60, 4);

        $storedCoinPrice = AppSetting::getFloat('coin_price_inr', 1);
        if ($storedCoinPrice > 0) {
            $rupeesPerCoin = round($storedCoinPrice, 4);
            // Keep pack ₹ aligned with editable 1-coin price when pack size is known.
            if ($packCoins > 0) {
                $packPrice = round($packCoins * $rupeesPerCoin, 4);
            }
        } else {
            $rupeesPerCoin = $packCoins > 0 ? round($packPrice / $packCoins, 4) : 1.0;
        }

        $audioEnabled = (bool) AppSetting::getFloat('service_audio_enabled', 1);
        $videoEnabled = (bool) AppSetting::getFloat('service_video_enabled', 1);
        $messageEnabled = (bool) AppSetting::getFloat('service_message_enabled', 1);

        return self::$ratesMemo = [
            'packCoins' => $packCoins,
            'packPriceInr' => $packPrice,
            'coinPriceInr' => $rupeesPerCoin,
            'rupeesPerCoin' => $rupeesPerCoin,
            'messageCoins' => $message,
            'imageMessageCoins' => $imageMessage,
            'voiceMessageCoins' => $voiceMessage,
            'audioCoinsPerMin' => $audioMin,
            'videoMaskCoinsPerMin' => $maskMin,
            'videoOpenCoinsPerMin' => $openMin,
            'audioCoinsPerSec' => round($audioSec, 4),
            'videoMaskCoinsPerSec' => round($maskSec, 4),
            'videoOpenCoinsPerSec' => round($openSec, 4),
            'messagePriceInr' => round($message * $rupeesPerCoin, 2),
            'imageMessagePriceInr' => round($imageMessage * $rupeesPerCoin, 2),
            'voiceMessagePriceInr' => round($voiceMessage * $rupeesPerCoin, 2),
            'audioPricePerMinInr' => round($audioMin * $rupeesPerCoin, 2),
            'videoMaskPricePerMinInr' => round($maskMin * $rupeesPerCoin, 2),
            'videoOpenPricePerMinInr' => round($openMin * $rupeesPerCoin, 2),
            'audioPricePerSecInr' => round($audioSec * $rupeesPerCoin, 4),
            'videoOpenPricePerSecInr' => round($openSec * $rupeesPerCoin, 4),
            'services' => [
                'audioEnabled' => $audioEnabled,
                'videoEnabled' => $videoEnabled,
                'messageEnabled' => $messageEnabled,
            ],
            'lowCoinThreshold' => self::lowCoinThreshold($rupeesPerCoin),
            'lowBalance' => self::lowBalanceSettings($rupeesPerCoin),
        ];
    }

    /**
     * Admin-managed low-balance popup settings (INR threshold + copy + cooldown).
     *
     * @return array{enabled: bool, thresholdInr: float, thresholdCoins: float, rupeesPerCoin: float, title: string, message: string, cooldownSeconds: int}
     */
    public static function lowBalanceSettings(?float $rupeesPerCoin = null): array
    {
        $rupeesPerCoin = $rupeesPerCoin ?? (float) self::rates()['rupeesPerCoin'];
        $thresholdInr = max(0, round(AppSetting::getFloat('low_balance_threshold_inr', 5), 2));
        $title = trim((string) AppSetting::getValue('low_balance_title', ''));
        $message = trim((string) AppSetting::getValue('low_balance_message', ''));

        return [
            'enabled' => (bool) AppSetting::getFloat('low_balance_popup_enabled', 1),
            'thresholdInr' => $thresholdInr,
            'thresholdCoins' => $rupeesPerCoin > 0 ? round($thresholdInr / $rupeesPerCoin, 2) : $thresholdInr,
            'rupeesPerCoin' => $rupeesPerCoin,
            'title' => $title !== '' ? $title : self::LOW_BALANCE_DEFAULT_TITLE,
            'message' => $message !== '' ? $message : self::LOW_BALANCE_DEFAULT_MESSAGE,
            'cooldownSeconds' => max(0, (int) AppSetting::getFloat('low_balance_cooldown_seconds', 300)),
        ];
    }

    /** Wallet credits at or below which a man is considered "low" (admin threshold ÷ ₹ per coin). */
    public static function lowCoinThreshold(?float $rupeesPerCoin = null): float
    {
        $rupeesPerCoin = $rupeesPerCoin ?? (float) self::rates()['rupeesPerCoin'];
        $thresholdInr = max(0, round(AppSetting::getFloat('low_balance_threshold_inr', 5), 2));

        return $rupeesPerCoin > 0 ? round($thresholdInr / $rupeesPerCoin, 2) : $thresholdInr;
    }

    public static function serviceEnabled(string $service): bool
    {
        $services = self::rates()['services'] ?? [];

        return match ($service) {
            'audio' => (bool) ($services['audioEnabled'] ?? true),
            'video' => (bool) ($services['videoEnabled'] ?? true),
            'message', 'chat' => (bool) ($services['messageEnabled'] ?? true),
            default => true,
        };
    }

    /**
     * Default recharge tiers for men (low → high). 1 coin = ₹1.
     *
     * @return list<array{key:string,coins:float,priceInr:float,label:string,badge:?string,enabled:bool,sort:int}>
     */
    public static function defaultPurchaseOffers(): array
    {
        $rpc = (float) self::rates()['rupeesPerCoin'];
        if ($rpc <= 0) {
            $rpc = 1.0;
        }
        $tiers = [
            ['key' => 'pack_49', 'coins' => 49, 'label' => 'Starter', 'badge' => null, 'sort' => 1],
            ['key' => 'pack_99', 'coins' => 99, 'label' => 'Plus', 'badge' => null, 'sort' => 2],
            ['key' => 'pack_199', 'coins' => 199, 'label' => 'Popular', 'badge' => 'Popular', 'sort' => 3],
            ['key' => 'pack_299', 'coins' => 299, 'label' => 'Standard', 'badge' => null, 'sort' => 4],
            ['key' => 'pack_499', 'coins' => 499, 'label' => 'Value', 'badge' => null, 'sort' => 5],
            ['key' => 'pack_999', 'coins' => 999, 'label' => 'Mega', 'badge' => null, 'sort' => 6],
            ['key' => 'pack_1999', 'coins' => 1999, 'label' => 'Ultra', 'badge' => 'Best', 'sort' => 7],
        ];
        $out = [];
        foreach ($tiers as $t) {
            $coins = (float) $t['coins'];
            $out[] = [
                'key' => $t['key'],
                'coins' => $coins,
                'priceInr' => round($coins * $rpc, 2),
                'label' => $t['label'],
                'badge' => $t['badge'],
                'enabled' => true,
                'sort' => $t['sort'],
            ];
        }

        return $out;
    }

    /**
     * Admin-managed coin purchase offers (exactly the packs men see on recharge).
     *
     * @return list<array{key:string,coins:float,priceInr:float,label:string,badge:?string,enabled:bool,sort:int}>
     */
    public static function purchaseOffers(bool $enabledOnly = false): array
    {
        $raw = AppSetting::getValue('coin_purchase_offers', null);
        $decoded = null;
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
        }
        $offers = is_array($decoded) && count($decoded) > 0
            ? self::normalizePurchaseOffers($decoded)
            : self::defaultPurchaseOffers();

        if ($enabledOnly) {
            $offers = array_values(array_filter($offers, static fn ($o) => ! empty($o['enabled'])));
        }
        usort($offers, static fn ($a, $b) => ($a['sort'] ?? 0) <=> ($b['sort'] ?? 0));

        return array_values($offers);
    }

    /** @param list<array<string,mixed>> $rows */
    public static function normalizePurchaseOffers(array $rows): array
    {
        $out = [];
        $i = 0;
        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }
            $i++;
            $coins = max(1, (float) ($row['coins'] ?? 0));
            $price = max(0.01, (float) ($row['priceInr'] ?? $row['price'] ?? 0));
            $key = trim((string) ($row['key'] ?? ''));
            if ($key === '') {
                $key = 'pack_'.(int) $coins;
            }
            $key = preg_replace('/[^a-zA-Z0-9_\-]/', '_', $key) ?: ('pack_'.$i);
            $label = trim((string) ($row['label'] ?? ''));
            if ($label === '') {
                $label = ((int) $coins).' wallet credits';
            }
            $badge = $row['badge'] ?? null;
            $badge = is_string($badge) && trim($badge) !== '' ? trim($badge) : null;
            $out[] = [
                'key' => $key,
                'coins' => round($coins, 2),
                'priceInr' => round($price, 2),
                'label' => mb_substr($label, 0, 80),
                'badge' => $badge ? mb_substr($badge, 0, 40) : null,
                'enabled' => array_key_exists('enabled', $row) ? (bool) $row['enabled'] : true,
                'sort' => (int) ($row['sort'] ?? $i),
            ];
            if (count($out) >= 10) {
                break;
            }
        }
        if (count($out) < 1) {
            return self::defaultPurchaseOffers();
        }

        return $out;
    }

    /** @param list<array<string,mixed>> $rows */
    public static function savePurchaseOffers(array $rows): array
    {
        $offers = self::normalizePurchaseOffers($rows);
        // Keep at least 4 slots for admin UX (pad from defaults if fewer saved).
        if (count($offers) < 4) {
            $defaults = self::defaultPurchaseOffers();
            foreach ($defaults as $d) {
                if (count($offers) >= 4) {
                    break;
                }
                $exists = false;
                foreach ($offers as $o) {
                    if ($o['key'] === $d['key']) {
                        $exists = true;
                        break;
                    }
                }
                if (! $exists) {
                    $offers[] = $d;
                }
            }
        }
        usort($offers, static fn ($a, $b) => ($a['sort'] ?? 0) <=> ($b['sort'] ?? 0));
        $offers = array_values($offers);
        AppSetting::putMany([
            'coin_purchase_offers' => json_encode($offers),
        ]);
        Cache::forget('talk_coin_packs_v1');
        // Keep legacy single-pack fields synced to the smallest enabled offer.
        $first = null;
        foreach ($offers as $o) {
            if (! empty($o['enabled'])) {
                $first = $o;
                break;
            }
        }
        $first = $first ?: ($offers[0] ?? null);
        if ($first) {
            AppSetting::putMany([
                'coin_pack_coins' => $first['coins'],
                'coin_pack_price_inr' => $first['priceInr'],
            ]);
        }

        return $offers;
    }

    public static function isMan(User $user): bool
    {
        return $user->gender === 'Man';
    }

    public static function isWoman(User $user): bool
    {
        return $user->gender === 'Woman';
    }

    /** The man in a pair always pays (women never spend coins). */
    public static function payerBetween(User $a, User $b): ?User
    {
        if (self::isMan($a)) {
            return $a;
        }
        if (self::isMan($b)) {
            return $b;
        }

        return null;
    }

    /** Video calls are open-face only (masked video option removed). */
    public static function videoStyleForPair(User $a, User $b): string
    {
        return 'open';
    }

    public static function balance(User $user): float
    {
        return round((float) $user->coins, 2);
    }

    public static function isLow(User $user): bool
    {
        return self::isMan($user) && self::balance($user) <= self::lowCoinThreshold();
    }

    public static function callRatePerSec(string $kind, ?string $videoStyle = null, ?float $lockedRate = null): float
    {
        if ($lockedRate !== null && $lockedRate > 0) {
            return round($lockedRate, 4);
        }
        $rates = self::rates();
        if ($kind === 'audio') {
            return (float) $rates['audioCoinsPerSec'];
        }

        return ($videoStyle === 'mask')
            ? (float) $rates['videoMaskCoinsPerSec']
            : (float) $rates['videoOpenCoinsPerSec'];
    }

    public static function callRatePerMin(string $kind, ?string $videoStyle = null): float
    {
        $rates = self::rates();
        if ($kind === 'audio') {
            return (float) $rates['audioCoinsPerMin'];
        }

        return ($videoStyle === 'mask')
            ? (float) $rates['videoMaskCoinsPerMin']
            : (float) $rates['videoOpenCoinsPerMin'];
    }

    public static function callCharge(string $kind, ?string $videoStyle, int $durationSeconds): float
    {
        if ($durationSeconds <= 0) {
            return 0.0;
        }

        return round($durationSeconds * self::callRatePerSec($kind, $videoStyle), 2);
    }

    public static function denyInsufficient(
        string $action,
        float $needed,
        float $balance,
        bool $partnerPays = false
    ): JsonResponse {
        return response()->json([
            'message' => $partnerPays
                ? 'His wallet balance is too low to continue. Ask him to recharge, or try again later.'
                : 'Your wallet balance is low. Recharge to continue '.$action.'.',
            'code' => $partnerPays ? 'partner_insufficient_coins' : 'insufficient_coins',
            'action' => $action,
            'needed' => $needed,
            'balance' => $balance,
            'lowCoins' => true,
            'partnerPays' => $partnerPays,
            'rates' => self::rates(),
        ], 402);
    }

    /** Only male senders pay for messages; women send free. */
    public static function assertMessage(User $sender): ?JsonResponse
    {
        if (! self::isMan($sender)) {
            return null;
        }
        if (! self::serviceEnabled('message')) {
            return response()->json(['message' => 'Messaging is temporarily disabled.', 'code' => 'service_disabled'], 403);
        }
        $needed = (float) self::rates()['messageCoins'];
        $balance = self::balance($sender);
        if ($balance + 0.0001 < $needed) {
            return self::denyInsufficient('chat', $needed, $balance, false);
        }

        return null;
    }

    /** Chat image send — men pay imageMessageCoins (default 30); women free. */
    public static function assertMessageImage(User $sender): ?JsonResponse
    {
        if (! self::isMan($sender)) {
            return null;
        }
        $needed = (float) self::rates()['imageMessageCoins'];
        $balance = self::balance($sender);
        if ($balance + 0.0001 < $needed) {
            return self::denyInsufficient('chat-image', $needed, $balance, false);
        }

        return null;
    }

    /** Chat voice note — men pay voiceMessageCoins (defaults to message coins); women free. */
    public static function assertMessageVoice(User $sender): ?JsonResponse
    {
        if (! self::isMan($sender)) {
            return null;
        }
        $needed = (float) self::rates()['voiceMessageCoins'];
        $balance = self::balance($sender);
        if ($balance + 0.0001 < $needed) {
            return self::denyInsufficient('chat', $needed, $balance, false);
        }

        return null;
    }

    /**
     * Coins needed to start/join a call (~10 seconds of talk time).
     */
    public static function callEntryCoins(string $kind, ?string $videoStyle = null): float
    {
        return max(1, round(self::callRatePerSec($kind, $videoStyle) * 10, 2));
    }

    /**
     * Call cost is always on the man.
     * - Woman may always place a call (ring) — man's wallet credits are checked when he answers/talks.
     * - Man must have wallet credits to place a call himself.
     */
    public static function assertCallStart(User $caller, User $callee, string $kind, ?string $videoStyle = null): ?JsonResponse
    {
        // Women never spend wallet credits — they can always dial. Man is gated on connect/answer.
        if (self::isWoman($caller)) {
            return null;
        }

        $payer = self::payerBetween($caller, $callee);
        if (! $payer) {
            return null;
        }

        $needed = self::callEntryCoins($kind, $videoStyle);
        $balance = self::balance($payer);
        if ($balance + 0.0001 < $needed) {
            return self::denyInsufficient($kind === 'audio' ? 'call' : 'video', $needed, $balance, false);
        }

        return null;
    }

    /**
     * Man must have wallet credits to receive/talk. Women may always answer.
     * Used when either party connects (answer / join live call).
     */
    public static function assertCallTalk(User $actor, User $caller, User $callee, string $kind, ?string $videoStyle = null): ?JsonResponse
    {
        $payer = self::payerBetween($caller, $callee);
        if (! $payer) {
            return null;
        }

        $needed = self::callEntryCoins($kind, $videoStyle);
        $balance = self::balance($payer);
        if ($balance + 0.0001 >= $needed) {
            return null;
        }

        $partnerPays = (int) $payer->id !== (int) $actor->id;

        return self::denyInsufficient($kind === 'audio' ? 'call' : 'video', $needed, $balance, $partnerPays);
    }

    public static function credit(User $user, float $amount, string $type, array $meta = [], ?string $refType = null, ?int $refId = null): CoinTransaction
    {
        return self::apply($user, abs($amount), $type, $meta, $refType, $refId);
    }

    public static function debit(User $user, float $amount, string $type, array $meta = [], ?string $refType = null, ?int $refId = null): CoinTransaction
    {
        return self::apply($user, -abs($amount), $type, $meta, $refType, $refId);
    }

    private static function apply(User $user, float $delta, string $type, array $meta, ?string $refType, ?int $refId): CoinTransaction
    {
        return DB::transaction(function () use ($user, $delta, $type, $meta, $refType, $refId) {
            $locked = User::where('id', $user->id)->lockForUpdate()->firstOrFail();
            $previous = (float) $locked->coins;
            $next = max(0, round($previous + $delta, 2));
            $actualDelta = round($next - $previous, 2);
            if ($delta < 0 && in_array($type, ['message', 'message_image', 'message_voice', 'audio', 'video_mask', 'video_open'], true)) {
                $meta['billingPolicy'] = [
                    ...self::revenueSplit(),
                    'rupeesPerCoin' => (float) self::rates()['rupeesPerCoin'],
                ];
                if ($actualDelta !== round($delta, 2)) {
                    $meta['requestedDebitCoins'] = abs(round($delta, 2));
                }
            }
            $locked->coins = $next;
            $locked->save();

            $tx = CoinTransaction::create([
                'user_id' => $locked->id,
                'type' => $type,
                'amount' => $actualDelta,
                'balance_after' => $next,
                'reference_type' => $refType,
                'reference_id' => $refId,
                'meta' => $meta,
            ]);

            $user->coins = $next;

            return $tx;
        });
    }

    public static function chargeMessage(
        User $sender,
        ?int $messageId = null,
        ?int $earnerId = null,
        ?int $conversationId = null
    ): ?CoinTransaction {
        if (! self::isMan($sender)) {
            return null;
        }
        $needed = (float) self::rates()['messageCoins'];

        $tx = self::debit($sender, $needed, 'message', self::messageChargeMeta(
            'Chat message sent',
            $needed,
            $earnerId,
            $conversationId
        ), 'message', $messageId);
        self::afterWomanEarned($earnerId);

        return $tx;
    }

    public static function chargeMessageImage(
        User $sender,
        ?int $messageId = null,
        ?int $earnerId = null,
        ?int $conversationId = null
    ): ?CoinTransaction {
        if (! self::isMan($sender)) {
            return null;
        }
        $needed = (float) self::rates()['imageMessageCoins'];

        $tx = self::debit($sender, $needed, 'message_image', self::messageChargeMeta(
            'Chat image sent',
            $needed,
            $earnerId,
            $conversationId
        ), 'message', $messageId);
        self::afterWomanEarned($earnerId);

        return $tx;
    }

    public static function chargeMessageVoice(
        User $sender,
        ?int $messageId = null,
        ?int $earnerId = null,
        ?int $conversationId = null
    ): ?CoinTransaction {
        if (! self::isMan($sender)) {
            return null;
        }
        $needed = (float) self::rates()['voiceMessageCoins'];

        $tx = self::debit($sender, $needed, 'message_voice', self::messageChargeMeta(
            'Chat voice note sent',
            $needed,
            $earnerId,
            $conversationId
        ), 'message', $messageId);
        self::afterWomanEarned($earnerId);

        return $tx;
    }

    private static function afterWomanEarned(?int $earnerId): void
    {
        if ($earnerId === null || $earnerId < 1) {
            return;
        }

        try {
            $earner = User::query()->find($earnerId);
            if ($earner && self::isWoman($earner)) {
                ReferralRewardService::evaluateForUser($earner);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /**
     * @return array{label: string, coins: float, earnerId?: int, conversationId?: int}
     */
    private static function messageChargeMeta(
        string $label,
        float $coins,
        ?int $earnerId,
        ?int $conversationId
    ): array {
        $meta = [
            'label' => $label,
            'coins' => $coins,
        ];
        if ($earnerId !== null && $earnerId > 0) {
            $meta['earnerId'] = $earnerId;
        }
        if ($conversationId !== null && $conversationId > 0) {
            $meta['conversationId'] = $conversationId;
        }

        return $meta;
    }

    public static function chargeCall(
        User $payer,
        string $kind,
        ?string $videoStyle,
        int $durationSeconds,
        ?int $callSessionId = null,
        ?float $lockedRatePerSec = null
    ): ?CoinTransaction {
        if (! self::isMan($payer)) {
            return null;
        }
        $rate = self::callRatePerSec($kind, $videoStyle, $lockedRatePerSec);
        $charge = $durationSeconds > 0 ? round($durationSeconds * $rate, 2) : 0.0;
        if ($charge <= 0) {
            return null;
        }
        $balance = self::balance($payer);
        $actual = min($charge, $balance);
        if ($actual <= 0) {
            return null;
        }
        $type = $kind === 'audio'
            ? 'audio'
            : ($videoStyle === 'mask' ? 'video_mask' : 'video_open');

        $tx = self::debit($payer, $actual, $type, [
            'kind' => $kind,
            'videoStyle' => $videoStyle,
            'durationSeconds' => $durationSeconds,
            'ratePerSec' => $rate,
            'ratePerMin' => round($rate * 60, 4),
            'requested' => $charge,
            'charged' => $actual,
        ], 'call_session', $callSessionId);

        if ($callSessionId) {
            $session = CallSession::query()->find($callSessionId);
            if ($session) {
                foreach ([(int) $session->caller_id, (int) $session->callee_id] as $peerId) {
                    if ($peerId > 0 && $peerId !== (int) $payer->id) {
                        self::afterWomanEarned($peerId);
                    }
                }
            }
        }

        return $tx;
    }

    /**
     * Mid-call metering: charge unpaid seconds using the session-locked rate.
     * Returns [tx|null, chargedCoins, billedSecondsTotal, balance, insufficient].
     *
     * @return array{0:?CoinTransaction,1:float,2:int,3:float,4:bool}
     */
    public static function chargeCallTick(
        User $payer,
        string $kind,
        ?string $videoStyle,
        int $elapsedSeconds,
        int $alreadyBilledSeconds,
        float $lockedRatePerSec,
        int $callSessionId
    ): array {
        $elapsedSeconds = max(0, $elapsedSeconds);
        $alreadyBilledSeconds = max(0, $alreadyBilledSeconds);
        $toBill = max(0, $elapsedSeconds - $alreadyBilledSeconds);
        if ($toBill < 1 || ! self::isMan($payer)) {
            return [null, 0.0, $alreadyBilledSeconds, self::balance($payer), false];
        }

        $rate = self::callRatePerSec($kind, $videoStyle, $lockedRatePerSec);
        $needed = round($toBill * $rate, 2);
        $balance = self::balance($payer);
        if ($balance + 0.0001 < $needed) {
            // Bill what they can afford (whole seconds).
            $affordableSecs = $rate > 0 ? (int) floor(($balance + 0.0001) / $rate) : 0;
            if ($affordableSecs < 1) {
                return [null, 0.0, $alreadyBilledSeconds, $balance, true];
            }
            $toBill = min($toBill, $affordableSecs);
            $needed = round($toBill * $rate, 2);
        }

        $tx = self::chargeCall($payer, $kind, $videoStyle, $toBill, $callSessionId, $rate);

        return [
            $tx,
            $tx ? abs((float) $tx->amount) : 0.0,
            $alreadyBilledSeconds + $toBill,
            self::balance($payer->fresh()),
            false,
        ];
    }

    public static function walletPayload(?User $user): array
    {
        if (! $user) {
            return ['balance' => 0, 'lowCoins' => false];
        }

        return [
            'balance' => self::balance($user),
            'lowCoins' => self::isLow($user),
            'lowCoinThreshold' => self::lowCoinThreshold(),
        ];
    }

    /** INR rates women earn when earning + bank details are set (admin-editable). */
    public static function womanRates(): array
    {
        $split = self::revenueSplit();

        return [
            'chat' => AppSetting::getFloat('woman_earn_chat_inr', 1.0),
            'voice' => AppSetting::getFloat('woman_earn_voice_inr', 10.0),
            'videoMask' => AppSetting::getFloat('woman_earn_video_mask_inr', 20.0),
            'videoOpen' => AppSetting::getFloat('woman_earn_video_open_inr', 30.0),
            'currency' => 'INR',
            'unit' => 'minute',
            'womanSharePct' => $split['womanSharePct'],
            'adminCommissionPct' => $split['adminCommissionPct'],
        ];
    }

    /**
     * Of each credit / gross INR: default 80% woman, 20% admin commission.
     * Percentages always normalized to sum 100.
     */
    public static function revenueSplit(): array
    {
        $woman = AppSetting::getFloat('earn_woman_share_pct', 80);
        $admin = AppSetting::getFloat('earn_admin_commission_pct', 20);
        $woman = max(0, min(100, $woman));
        $admin = max(0, min(100, $admin));
        $sum = $woman + $admin;
        if ($sum <= 0) {
            $woman = 80;
            $admin = 20;
            $sum = 100;
        }
        if (abs($sum - 100) > 0.01) {
            $woman = round(($woman / $sum) * 100, 2);
            $admin = round(100 - $woman, 2);
        }

        return [
            'womanSharePct' => $woman,
            'adminCommissionPct' => $admin,
        ];
    }

    /** @return array{gross: float, woman: float, admin: float} */
    public static function splitGross(float $gross, ?array $recordedPolicy = null): array
    {
        $gross = max(0, round($gross, 4));
        $split = isset($recordedPolicy['womanSharePct'], $recordedPolicy['adminCommissionPct'])
            ? $recordedPolicy : self::revenueSplit();
        $woman = round($gross * ($split['womanSharePct'] / 100), 2);
        $admin = round($gross * ($split['adminCommissionPct'] / 100), 2);
        // Fix rounding so parts never exceed gross.
        if ($woman + $admin > $gross) {
            $admin = max(0, round($gross - $woman, 2));
        }

        return [
            'gross' => round($gross, 2),
            'woman' => $woman,
            'admin' => $admin,
        ];
    }

    public static function canShowEarnings(User $user): bool
    {
        // Header + earnings totals: all women (bank details only required to withdraw).
        return self::isWoman($user);
    }

    public static function hasBankDetails(User $user): bool
    {
        $legal = trim((string) $user->legal_name);
        $bank = trim((string) $user->bank_name);

        return $legal !== '' && $bank !== ''
            && trim((string) $user->account_number) !== '' && trim((string) $user->ifsc) !== '';
    }

    public static function canRequestWithdraw(User $user): bool
    {
        return self::isWoman($user) && self::hasBankDetails($user) && self::bankAccountVerified($user);
    }

    /** True when bank details have been admin-verified for payouts. */
    public static function bankAccountVerified(User $user): bool
    {
        if (! Schema::hasColumn('users', 'bank_verification_status')) {
            return self::hasBankDetails($user);
        }

        return strtolower((string) ($user->bank_verification_status ?? 'unverified')) === 'verified';
    }

    public static function payoutVerified(User $user): bool
    {
        // Identity / video payout verification only. Bank KYC is bankAccountVerified().
        return GenderVerificationService::withdrawalVideoSatisfied($user);
    }

    public static function minWithdrawInr(): float
    {
        return max(1, round(AppSetting::getFloat('min_withdraw_inr', 100), 2));
    }

    /** Wallet credits charged on one talk usage (from meta, else estimated from rates). */
    public static function usageCoins(TalkUsage $usage, ?array $coinRates = null): float
    {
        $meta = is_array($usage->meta) ? $usage->meta : [];
        if (! empty($meta['coinsSpent'])) {
            return round(abs((float) $meta['coinsSpent']), 2);
        }
        if (! empty($meta['coinsCharged'])) {
            return round(abs((float) $meta['coinsCharged']), 2);
        }

        $coinRates = $coinRates ?? self::rates();
        $kind = (string) $usage->kind;
        if ($kind === 'chat') {
            return round(max(0, (int) $usage->messages_sent) * (float) $coinRates['messageCoins'], 2);
        }

        $seconds = max(0, (int) $usage->duration_seconds);
        if ($seconds <= 0) {
            return 0.0;
        }
        $style = $meta['videoStyle'] ?? 'open';

        return self::callCharge($kind === 'audio' ? 'audio' : 'video', $style, $seconds);
    }

    /**
     * Gross INR for one talk usage (before woman/admin split).
     * Prefers wallet credits spent/charged × pack price; falls back to configured rates.
     */
    public static function usageGrossInr(TalkUsage $usage, ?array $rates = null, ?float $rupeesPerCoin = null): float
    {
        $rates = $rates ?? self::womanRates();
        $rupeesPerCoin = $rupeesPerCoin ?? (float) self::rates()['rupeesPerCoin'];
        $coins = self::usageCoins($usage);
        if ($coins > 0) {
            return round($coins * $rupeesPerCoin, 4);
        }

        $meta = is_array($usage->meta) ? $usage->meta : [];
        $kind = (string) $usage->kind;

        if ($kind === 'chat') {
            $msgs = max(0, (int) $usage->messages_sent);

            return round($msgs * (float) $rates['chat'], 4);
        }

        $seconds = max(0, (int) $usage->duration_seconds);
        if ($seconds <= 0) {
            return 0.0;
        }
        $minutes = $seconds / 60;
        if ($kind === 'audio') {
            return round($minutes * (float) $rates['voice'], 4);
        }
        if ($kind === 'video') {
            $style = $meta['videoStyle'] ?? null;
            $rate = $style === 'mask'
                ? (float) $rates['videoMask']
                : (float) $rates['videoOpen'];

            return round($minutes * $rate, 4);
        }

        return 0.0;
    }

    /** Fast woman earn totals (no item list) for admin list cards. */
    public static function womanEarnTotals(User $user): array
    {
        $rates = self::womanRates();
        $rupeesPerCoin = (float) self::rates()['rupeesPerCoin'];
        $gross = 0.0;
        $woman = 0.0;
        $admin = 0.0;

        TalkUsage::query()
            ->where('peer_id', $user->id)
            ->whereIn('status', ['ended', 'active', 'missed'])
            ->orderBy('id')
            ->select(['id', 'kind', 'duration_seconds', 'messages_sent', 'meta', 'status'])
            ->chunkById(300, function ($rows) use (&$gross, &$woman, &$admin, $rates, $rupeesPerCoin) {
                foreach ($rows as $usage) {
                    $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rupeesPerCoin));
                    if ($parts['gross'] <= 0) {
                        continue;
                    }
                    $gross += $parts['gross'];
                    $woman += $parts['woman'];
                    $admin += $parts['admin'];
                }
            });

        return [
            'gross' => round($gross, 2),
            'woman' => round($woman, 2),
            'admin' => round($admin, 2),
        ];
    }

    /** Compact wallet figures for every admin member row. */
    public static function memberWalletSummary(User $user): array
    {
        $rpc = (float) self::rates()['rupeesPerCoin'];
        $balanceCoins = self::balance($user);
        $purchasedCoins = round((float) CoinTransaction::query()
            ->where('user_id', $user->id)
            ->where('amount', '>', 0)
            ->whereIn('type', ['purchase', 'adjust'])
            ->sum('amount'), 2);
        $purchasedInrPaid = round((float) TalkPayment::query()
            ->where('user_id', $user->id)
            ->where('status', 'paid')
            ->sum('amount'), 2);
        $purchasedInr = $purchasedInrPaid > 0
            ? $purchasedInrPaid
            : round($purchasedCoins * $rpc, 2);
        $spentCoins = round(abs((float) CoinTransaction::query()
            ->where('user_id', $user->id)
            ->where('amount', '<', 0)
            ->sum('amount')), 2);
        $spentInr = round($spentCoins * $rpc, 2);

        $peersSpentWith = (int) TalkUsage::query()
            ->where('user_id', $user->id)
            ->whereNotNull('peer_id')
            ->distinct()
            ->count('peer_id');
        $spendersCount = (int) TalkUsage::query()
            ->where('peer_id', $user->id)
            ->whereNotNull('user_id')
            ->distinct()
            ->count('user_id');

        $role = self::isWoman($user) ? 'woman' : (self::isMan($user) ? 'man' : 'other');

        return [
            'role' => $role,
            'coinPriceInr' => $rpc,
            'balanceCoins' => $balanceCoins,
            'balanceInr' => round($balanceCoins * $rpc, 2),
            'purchasedCoins' => $purchasedCoins,
            'purchasedInr' => $purchasedInr,
            'spentCoins' => $spentCoins,
            'spentInr' => $spentInr,
            'earnedInr' => 0.0,
            'grossInr' => 0.0,
            'adminCommissionInr' => 0.0,
            'peersSpentWith' => $peersSpentWith,
            'spendersCount' => $spendersCount,
        ];
    }

    /**
     * Full admin money ledger: purchases, spend-by-woman (men), earn-by-man (women).
     */
    public static function memberMoneyLedger(User $user): array
    {
        $summary = self::memberWalletSummary($user);
        $rpc = (float) $summary['coinPriceInr'];
        $rates = self::womanRates();
        $coinRates = self::rates();
        $split = self::revenueSplit();

        $purchases = CoinTransaction::query()
            ->where('user_id', $user->id)
            ->where('amount', '>', 0)
            ->whereIn('type', ['purchase', 'adjust'])
            ->orderByDesc('id')
            ->limit(60)
            ->get()
            ->map(function (CoinTransaction $tx) use ($rpc) {
                $meta = is_array($tx->meta) ? $tx->meta : [];
                $coins = round(abs((float) $tx->amount), 2);
                $priceInr = isset($meta['priceInr'])
                    ? round((float) $meta['priceInr'], 2)
                    : round($coins * $rpc, 2);

                return [
                    'id' => $tx->id,
                    'type' => $tx->type,
                    'coins' => $coins,
                    'priceInr' => $priceInr,
                    'balanceAfter' => round((float) $tx->balance_after, 2),
                    'pack' => $meta['pack'] ?? null,
                    'label' => $tx->type === 'purchase' ? 'Wallet recharge' : 'Admin credit',
                    'at' => optional($tx->created_at)->toIso8601String(),
                    'time' => optional($tx->created_at)?->diffForHumans(),
                ];
            })
            ->values()
            ->all();

        $payments = TalkPayment::query()
            ->where('user_id', $user->id)
            ->where('status', 'paid')
            ->orderByDesc('id')
            ->limit(40)
            ->get()
            ->map(function (TalkPayment $p) {
                $meta = is_array($p->meta) ? $p->meta : [];

                return [
                    'id' => $p->id,
                    'planKey' => $p->plan_key,
                    'amountInr' => round((float) $p->amount, 2),
                    'coins' => isset($meta['coins']) ? round((float) $meta['coins'], 2) : null,
                    'label' => $meta['label'] ?? ($p->plan_key ?: 'Payment'),
                    'demo' => (bool) $p->demo,
                    'at' => optional($p->created_at)->toIso8601String(),
                    'time' => optional($p->created_at)?->diffForHumans(),
                ];
            })
            ->values()
            ->all();

        $recentDebits = CoinTransaction::query()
            ->where('user_id', $user->id)
            ->where('amount', '<', 0)
            ->orderByDesc('id')
            ->limit(40)
            ->get()
            ->map(function (CoinTransaction $tx) use ($rpc) {
                $coins = round(abs((float) $tx->amount), 2);
                $meta = is_array($tx->meta) ? $tx->meta : [];

                return [
                    'id' => $tx->id,
                    'type' => $tx->type,
                    'coins' => $coins,
                    'priceInr' => round($coins * $rpc, 2),
                    'label' => $meta['label'] ?? match ($tx->type) {
                        'message' => 'Chat message',
                        'audio' => 'Voice call',
                        'video_mask' => 'Video call (mask)',
                        'video_open' => 'Video call',
                        default => ucfirst((string) $tx->type),
                    },
                    'at' => optional($tx->created_at)->toIso8601String(),
                    'time' => optional($tx->created_at)?->diffForHumans(),
                ];
            })
            ->values()
            ->all();

        $peerBrief = static function (?User $u): ?array {
            if (! $u) {
                return null;
            }

            return [
                'id' => (string) $u->id,
                'name' => $u->display_name ?: $u->name,
                'email' => $u->email,
                'gender' => $u->gender,
                'city' => $u->city ?: $u->district,
            ];
        };

        $spendByPeer = [];
        $spendUsages = TalkUsage::query()
            ->where('user_id', $user->id)
            ->with(['peer:id,name,display_name,email,gender,city,district'])
            ->orderByDesc('id')
            ->limit(250)
            ->get();

        foreach ($spendUsages as $usage) {
            $pid = (int) ($usage->peer_id ?: 0);
            $key = $pid > 0 ? (string) $pid : 'unknown';
            if (! isset($spendByPeer[$key])) {
                $spendByPeer[$key] = [
                    'peer' => $peerBrief($usage->peer),
                    'peerId' => $pid > 0 ? (string) $pid : null,
                    'coins' => 0.0,
                    'spentInr' => 0.0,
                    'chatCoins' => 0.0,
                    'audioCoins' => 0.0,
                    'videoCoins' => 0.0,
                    'chatInr' => 0.0,
                    'audioInr' => 0.0,
                    'videoInr' => 0.0,
                    'chatSessions' => 0,
                    'audioCalls' => 0,
                    'videoCalls' => 0,
                    'messages' => 0,
                    'sessions' => [],
                ];
            }
            $coins = self::usageCoins($usage, $coinRates);
            $gross = self::usageGrossInr($usage, $rates, $rpc);
            $kind = (string) $usage->kind;
            $spendByPeer[$key]['coins'] += $coins;
            $spendByPeer[$key]['spentInr'] += $gross;
            if ($kind === 'chat') {
                $spendByPeer[$key]['chatCoins'] += $coins;
                $spendByPeer[$key]['chatInr'] += $gross;
                $spendByPeer[$key]['chatSessions']++;
                $spendByPeer[$key]['messages'] += max(0, (int) $usage->messages_sent);
            } elseif ($kind === 'audio') {
                $spendByPeer[$key]['audioCoins'] += $coins;
                $spendByPeer[$key]['audioInr'] += $gross;
                $spendByPeer[$key]['audioCalls']++;
            } elseif ($kind === 'video') {
                $spendByPeer[$key]['videoCoins'] += $coins;
                $spendByPeer[$key]['videoInr'] += $gross;
                $spendByPeer[$key]['videoCalls']++;
            }
            if (count($spendByPeer[$key]['sessions']) < 12) {
                $meta = is_array($usage->meta) ? $usage->meta : [];
                $spendByPeer[$key]['sessions'][] = [
                    'id' => $usage->id,
                    'kind' => $kind,
                    'status' => $usage->status,
                    'coins' => $coins,
                    'spentInr' => round($gross, 2),
                    'messages' => (int) $usage->messages_sent,
                    'durationSeconds' => (int) $usage->duration_seconds,
                    'durationLabel' => self::formatDurationLabel((int) $usage->duration_seconds),
                    'videoStyle' => $meta['videoStyle'] ?? null,
                    'at' => optional($usage->ended_at ?: $usage->started_at)?->toIso8601String(),
                    'time' => optional($usage->ended_at ?: $usage->started_at)?->diffForHumans(),
                ];
            }
        }

        $spendByPeer = array_values(array_map(static function (array $row) {
            foreach (['coins', 'spentInr', 'chatCoins', 'audioCoins', 'videoCoins', 'chatInr', 'audioInr', 'videoInr'] as $f) {
                $row[$f] = round((float) $row[$f], 2);
            }

            return $row;
        }, $spendByPeer));
        usort($spendByPeer, static fn ($a, $b) => $b['spentInr'] <=> $a['spentInr']);

        $earnBySpender = [];
        $earnUsages = TalkUsage::query()
            ->where('peer_id', $user->id)
            ->with(['user:id,name,display_name,email,gender,city,district'])
            ->orderByDesc('id')
            ->limit(250)
            ->get();

        foreach ($earnUsages as $usage) {
            $sid = (int) ($usage->user_id ?: 0);
            $key = $sid > 0 ? (string) $sid : 'unknown';
            if (! isset($earnBySpender[$key])) {
                $earnBySpender[$key] = [
                    'spender' => $peerBrief($usage->user),
                    'spenderId' => $sid > 0 ? (string) $sid : null,
                    'coins' => 0.0,
                    'grossInr' => 0.0,
                    'earnedInr' => 0.0,
                    'adminCommissionInr' => 0.0,
                    'chatCoins' => 0.0,
                    'audioCoins' => 0.0,
                    'videoCoins' => 0.0,
                    'chatEarnInr' => 0.0,
                    'audioEarnInr' => 0.0,
                    'videoEarnInr' => 0.0,
                    'chatSessions' => 0,
                    'audioCalls' => 0,
                    'videoCalls' => 0,
                    'messages' => 0,
                    'sessions' => [],
                ];
            }
            $coins = self::usageCoins($usage, $coinRates);
            $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rpc));
            $kind = (string) $usage->kind;
            $earnBySpender[$key]['coins'] += $coins;
            $earnBySpender[$key]['grossInr'] += $parts['gross'];
            $earnBySpender[$key]['earnedInr'] += $parts['woman'];
            $earnBySpender[$key]['adminCommissionInr'] += $parts['admin'];
            if ($kind === 'chat') {
                $earnBySpender[$key]['chatCoins'] += $coins;
                $earnBySpender[$key]['chatEarnInr'] += $parts['woman'];
                $earnBySpender[$key]['chatSessions']++;
                $earnBySpender[$key]['messages'] += max(0, (int) $usage->messages_sent);
            } elseif ($kind === 'audio') {
                $earnBySpender[$key]['audioCoins'] += $coins;
                $earnBySpender[$key]['audioEarnInr'] += $parts['woman'];
                $earnBySpender[$key]['audioCalls']++;
            } elseif ($kind === 'video') {
                $earnBySpender[$key]['videoCoins'] += $coins;
                $earnBySpender[$key]['videoEarnInr'] += $parts['woman'];
                $earnBySpender[$key]['videoCalls']++;
            }
            if (count($earnBySpender[$key]['sessions']) < 12) {
                $meta = is_array($usage->meta) ? $usage->meta : [];
                $earnBySpender[$key]['sessions'][] = [
                    'id' => $usage->id,
                    'kind' => $kind,
                    'status' => $usage->status,
                    'coins' => $coins,
                    'grossInr' => round($parts['gross'], 2),
                    'earnedInr' => round($parts['woman'], 2),
                    'adminCommissionInr' => round($parts['admin'], 2),
                    'messages' => (int) $usage->messages_sent,
                    'durationSeconds' => (int) $usage->duration_seconds,
                    'durationLabel' => self::formatDurationLabel((int) $usage->duration_seconds),
                    'videoStyle' => $meta['videoStyle'] ?? null,
                    'at' => optional($usage->ended_at ?: $usage->started_at)?->toIso8601String(),
                    'time' => optional($usage->ended_at ?: $usage->started_at)?->diffForHumans(),
                ];
            }
        }

        $earnBySpender = array_values(array_map(static function (array $row) {
            foreach ([
                'coins', 'grossInr', 'earnedInr', 'adminCommissionInr',
                'chatCoins', 'audioCoins', 'videoCoins',
                'chatEarnInr', 'audioEarnInr', 'videoEarnInr',
            ] as $f) {
                $row[$f] = round((float) $row[$f], 2);
            }

            return $row;
        }, $earnBySpender));
        usort($earnBySpender, static fn ($a, $b) => $b['earnedInr'] <=> $a['earnedInr']);

        // List-friendly top peers (no session arrays) for nested previews.
        $topSpendPeers = array_map(static function (array $row) {
            unset($row['sessions']);

            return $row;
        }, array_slice($spendByPeer, 0, 8));
        $topEarnSpenders = array_map(static function (array $row) {
            unset($row['sessions']);

            return $row;
        }, array_slice($earnBySpender, 0, 8));

        $summary['earnedInr'] = round(array_sum(array_column($earnBySpender, 'earnedInr')), 2);
        $summary['grossInr'] = round(array_sum(array_column($earnBySpender, 'grossInr')), 2);
        $summary['adminCommissionInr'] = round(array_sum(array_column($earnBySpender, 'adminCommissionInr')), 2);
        // Prefer spend reconstructed from talk sessions when wallet ledger is empty / partial.
        $sessionSpentCoins = round(array_sum(array_column($spendByPeer, 'coins')), 2);
        $sessionSpentInr = round(array_sum(array_column($spendByPeer, 'spentInr')), 2);
        if ($sessionSpentCoins > $summary['spentCoins']) {
            $summary['spentCoins'] = $sessionSpentCoins;
            $summary['spentInr'] = $sessionSpentInr;
        }
        $summary['peersSpentWith'] = count(array_filter($spendByPeer, static fn ($r) => ! empty($r['peerId'])));
        $summary['spendersCount'] = count(array_filter($earnBySpender, static fn ($r) => ! empty($r['spenderId'])));

        return array_merge($summary, [
            'split' => $split,
            'purchases' => $purchases,
            'payments' => $payments,
            'recentDebits' => $recentDebits,
            'spendByPeer' => $spendByPeer,
            'earnBySpender' => $earnBySpender,
            'topSpendPeers' => $topSpendPeers,
            'topEarnSpenders' => $topEarnSpenders,
        ]);
    }

    /**
     * Detailed ledger of woman earnings from paid chats/calls (she is peer).
     * Gross credit value is split: woman share (default 80%) + admin commission (default 20%).
     */
    public static function womanEarningsLedger(User $user): array
    {
        $rates = self::womanRates();
        $split = self::revenueSplit();
        $rupeesPerCoin = (float) self::rates()['rupeesPerCoin'];
        $breakdown = [
            'chat' => 0.0,
            'audio' => 0.0,
            'video' => 0.0,
        ];
        $grossBreakdown = [
            'chat' => 0.0,
            'audio' => 0.0,
            'video' => 0.0,
        ];
        $adminBreakdown = [
            'chat' => 0.0,
            'audio' => 0.0,
            'video' => 0.0,
        ];
        $stats = [
            'chatSessions' => 0,
            'messages' => 0,
            'audioMinutes' => 0.0,
            'videoMinutes' => 0.0,
            'audioCalls' => 0,
            'videoCalls' => 0,
        ];
        $items = [];
        $grossTotal = 0.0;
        $adminTotal = 0.0;

        $usages = TalkUsage::query()
            ->where('peer_id', $user->id)
            ->whereIn('status', ['ended', 'active', 'missed'])
            ->orderByDesc('id')
            ->get(['id', 'kind', 'duration_seconds', 'messages_sent', 'meta', 'status', 'started_at', 'ended_at']);

        foreach ($usages as $usage) {
            $meta = is_array($usage->meta) ? $usage->meta : [];
            $kind = (string) $usage->kind;
            $label = 'Activity';
            $detail = '';
            $bucket = 'chat';

            if ($kind === 'chat') {
                $stats['chatSessions']++;
                $msgs = max(0, (int) $usage->messages_sent);
                $stats['messages'] += $msgs;
                $bucket = 'chat';
                $label = 'Chat messages';
                $detail = $msgs.' message'.($msgs === 1 ? '' : 's');
            } else {
                $seconds = max(0, (int) $usage->duration_seconds);
                $minutes = $seconds / 60;
                if ($seconds <= 0 && $usage->status === 'missed') {
                    $label = $kind === 'video' ? 'Missed video call' : 'Missed voice call';
                    $detail = 'No answer';
                } elseif ($kind === 'audio') {
                    $stats['audioCalls']++;
                    $stats['audioMinutes'] += $minutes;
                    $bucket = 'audio';
                    $label = 'Voice call';
                    $detail = self::formatDurationLabel($seconds);
                } elseif ($kind === 'video') {
                    $stats['videoCalls']++;
                    $stats['videoMinutes'] += $minutes;
                    $bucket = 'video';
                    $style = $meta['videoStyle'] ?? null;
                    $label = $style === 'mask' ? 'Video call (masked)' : 'Video call';
                    $detail = self::formatDurationLabel($seconds);
                }
            }

            $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rupeesPerCoin));
            if ($parts['gross'] <= 0 && $usage->status !== 'missed') {
                continue;
            }

            $grossBreakdown[$bucket] = ($grossBreakdown[$bucket] ?? 0) + $parts['gross'];
            $breakdown[$bucket] = ($breakdown[$bucket] ?? 0) + $parts['woman'];
            $adminBreakdown[$bucket] = ($adminBreakdown[$bucket] ?? 0) + $parts['admin'];
            $grossTotal += $parts['gross'];
            $adminTotal += $parts['admin'];

            $items[] = [
                'id' => 'usage-'.$usage->id,
                'kind' => $kind,
                'label' => $label,
                'detail' => $detail,
                'gross' => $parts['gross'],
                'amount' => $parts['woman'],
                'adminCommission' => $parts['admin'],
                'status' => $usage->status,
                'at' => optional($usage->ended_at ?: $usage->started_at)?->toIso8601String(),
                'time' => optional($usage->ended_at ?: $usage->started_at)?->timezone('Asia/Kolkata')->format('g:i A'),
            ];
        }

        $referralBonusTotal = 0.0;
        if (Schema::hasTable('referrals')) {
            $referralBonuses = DB::table('referrals')
                ->where('referrer_id', $user->id)
                ->whereNotNull('rewarded_at')
                ->orderByDesc('rewarded_at')
                ->get(['id', 'reward_amount_inr', 'rewarded_at', 'referred_id', 'reward_transaction_ref']);
            foreach ($referralBonuses as $bonus) {
                $amount = round((float) $bonus->reward_amount_inr, 2);
                if ($amount <= 0) {
                    continue;
                }
                $referralBonusTotal += $amount;
                $at = $bonus->rewarded_at ? Carbon::parse($bonus->rewarded_at) : now();
                $items[] = [
                    'id' => 'referral-'.$bonus->id,
                    'kind' => 'referral',
                    'label' => 'Referral Bonus',
                    'detail' => 'One-time referral reward',
                    'gross' => $amount,
                    'amount' => $amount,
                    'adminCommission' => 0.0,
                    'status' => 'credited',
                    'at' => $at->toIso8601String(),
                    'time' => $at->timezone('Asia/Kolkata')->format('g:i A'),
                ];
            }
        }

        $days = self::groupEarningsByDay($items);

        $total = round(
            $breakdown['chat'] + $breakdown['audio'] + $breakdown['video'] + $referralBonusTotal,
            2
        );

        return [
            'total' => $total,
            'grossTotal' => round($grossTotal, 2),
            'adminCommissionTotal' => round($adminTotal, 2),
            'split' => $split,
            'breakdown' => [
                'chat' => round($breakdown['chat'], 2),
                'audio' => round($breakdown['audio'], 2),
                'video' => round($breakdown['video'], 2),
                'referral' => round($referralBonusTotal, 2),
            ],
            'grossBreakdown' => [
                'chat' => round($grossBreakdown['chat'], 2),
                'audio' => round($grossBreakdown['audio'], 2),
                'video' => round($grossBreakdown['video'], 2),
            ],
            'adminBreakdown' => [
                'chat' => round($adminBreakdown['chat'], 2),
                'audio' => round($adminBreakdown['audio'], 2),
                'video' => round($adminBreakdown['video'], 2),
            ],
            'stats' => [
                'chatSessions' => $stats['chatSessions'],
                'messages' => $stats['messages'],
                'audioCalls' => $stats['audioCalls'],
                'videoCalls' => $stats['videoCalls'],
                'audioMinutes' => round($stats['audioMinutes'], 2),
                'videoMinutes' => round($stats['videoMinutes'], 2),
            ],
            'items' => array_slice($items, 0, 40),
            'days' => $days,
        ];
    }

    /**
     * Recent paid talk rows for one IST calendar day (cursor = previous page's last usage id).
     *
     * @return array{items: list<array<string, mixed>>, nextCursor: string|null}
     */
    public static function womanDayActivity(User $user, string $dateIst, ?int $beforeId = null, int $limit = 15): array
    {
        $limit = max(1, min(40, $limit));
        $tz = 'Asia/Kolkata';
        $dayStart = Carbon::parse($dateIst, $tz)->startOfDay();
        $start = $dayStart->copy()->timezone(config('app.timezone'));
        $end = $dayStart->copy()->addDay()->timezone(config('app.timezone'));
        $rates = self::womanRates();
        $rupeesPerCoin = (float) self::rates()['rupeesPerCoin'];

        $query = TalkUsage::query()
            ->where('peer_id', $user->id)
            ->whereIn('status', ['ended', 'active'])
            ->where(function ($outer) {
                $outer->where(function ($chat) {
                    $chat->where('kind', 'chat')->where('messages_sent', '>', 0);
                })->orWhere(function ($call) {
                    $call->whereIn('kind', ['audio', 'video'])->where('duration_seconds', '>', 0);
                });
            })
            ->where(function ($outer) use ($start, $end) {
                $outer->where(function ($ended) use ($start, $end) {
                    $ended->whereNotNull('ended_at')
                        ->where('ended_at', '>=', $start)
                        ->where('ended_at', '<', $end);
                })->orWhere(function ($started) use ($start, $end) {
                    $started->whereNull('ended_at')
                        ->where('started_at', '>=', $start)
                        ->where('started_at', '<', $end);
                });
            })
            ->orderByDesc('id');

        if ($beforeId !== null && $beforeId > 0) {
            $query->where('id', '<', $beforeId);
        }

        $rows = $query
            ->limit($limit + 1)
            ->get(['id', 'kind', 'duration_seconds', 'messages_sent', 'meta', 'status', 'started_at', 'ended_at']);

        $hasMore = $rows->count() > $limit;
        $page = $rows->take($limit);
        $items = [];
        foreach ($page as $usage) {
            $item = self::earningItemFromUsage($usage, $rates, $rupeesPerCoin);
            if ($item !== null && (float) $item['amount'] > 0) {
                $items[] = $item;
            }
        }

        return [
            'items' => $items,
            'nextCursor' => $hasMore && $page->isNotEmpty() ? (string) $page->last()->id : null,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function earningItemFromUsage(TalkUsage $usage, ?array $rates = null, ?float $rupeesPerCoin = null): ?array
    {
        $rates ??= self::womanRates();
        $rupeesPerCoin ??= (float) self::rates()['rupeesPerCoin'];
        $meta = is_array($usage->meta) ? $usage->meta : [];
        $kind = (string) $usage->kind;
        $label = 'Activity';
        $detail = '';

        if ($kind === 'chat') {
            $msgs = max(0, (int) $usage->messages_sent);
            $label = 'Chat messages';
            $detail = $msgs.' message'.($msgs === 1 ? '' : 's');
        } else {
            $seconds = max(0, (int) $usage->duration_seconds);
            if ($seconds <= 0 && $usage->status === 'missed') {
                $label = $kind === 'video' ? 'Missed video call' : 'Missed voice call';
                $detail = 'No answer';
            } elseif ($kind === 'audio') {
                $label = 'Voice call';
                $detail = self::formatDurationLabel($seconds);
            } elseif ($kind === 'video') {
                $style = $meta['videoStyle'] ?? null;
                $label = $style === 'mask' ? 'Video call (masked)' : 'Video call';
                $detail = self::formatDurationLabel($seconds);
            }
        }

        $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rupeesPerCoin));
        if ($parts['gross'] <= 0 && $usage->status !== 'missed') {
            return null;
        }

        return [
            'id' => 'usage-'.$usage->id,
            'kind' => $kind,
            'label' => $label,
            'detail' => $detail,
            'gross' => $parts['gross'],
            'amount' => $parts['woman'],
            'adminCommission' => $parts['admin'],
            'status' => $usage->status,
            'at' => optional($usage->ended_at ?: $usage->started_at)?->toIso8601String(),
            'time' => optional($usage->ended_at ?: $usage->started_at)?->timezone('Asia/Kolkata')->format('g:i A'),
        ];
    }

    /**
     * India calendar days so “today” matches the member’s payout day.
     *
     * @param  list<array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    private static function groupEarningsByDay(array $items): array
    {
        $tz = 'Asia/Kolkata';
        $today = now($tz)->toDateString();
        $yesterday = now($tz)->subDay()->toDateString();
        $byDay = [];

        foreach ($items as $item) {
            $raw = $item['at'] ?? null;
            try {
                $date = $raw
                    ? Carbon::parse($raw)->timezone($tz)->toDateString()
                    : $today;
            } catch (\Throwable) {
                $date = $today;
            }

            if (! isset($byDay[$date])) {
                $byDay[$date] = [
                    'date' => $date,
                    'label' => $date === $today
                        ? 'Today'
                        : ($date === $yesterday
                            ? 'Yesterday'
                            : Carbon::parse($date)->timezone($tz)->format('d M')),
                    'total' => 0.0,
                    'gross' => 0.0,
                    'adminCommission' => 0.0,
                    'chat' => 0.0,
                    'audio' => 0.0,
                    'video' => 0.0,
                    'referral' => 0.0,
                    'count' => 0,
                    'items' => [],
                ];
            }

            $kind = (string) ($item['kind'] ?? 'chat');
            $bucket = match ($kind) {
                'audio' => 'audio',
                'video' => 'video',
                'referral' => 'referral',
                default => 'chat',
            };
            $amount = (float) ($item['amount'] ?? 0);
            $gross = (float) ($item['gross'] ?? 0);
            $commission = (float) ($item['adminCommission'] ?? 0);
            $byDay[$date]['total'] += $amount;
            $byDay[$date]['gross'] += $gross;
            $byDay[$date]['adminCommission'] += $commission;
            $byDay[$date][$bucket] += $amount;
            $byDay[$date]['count']++;
            if (count($byDay[$date]['items']) < 40) {
                $byDay[$date]['items'][] = $item;
            }
        }

        if (! isset($byDay[$today])) {
            $byDay = [
                $today => [
                    'date' => $today,
                    'label' => 'Today',
                    'total' => 0.0,
                    'gross' => 0.0,
                    'adminCommission' => 0.0,
                    'chat' => 0.0,
                    'audio' => 0.0,
                    'video' => 0.0,
                    'referral' => 0.0,
                    'count' => 0,
                    'items' => [],
                ],
            ] + $byDay;
        }

        $days = array_values($byDay);
        foreach ($days as &$day) {
            $day['total'] = round($day['total'], 2);
            $day['gross'] = round($day['gross'], 2);
            $day['adminCommission'] = round($day['adminCommission'], 2);
            $day['chat'] = round($day['chat'], 2);
            $day['audio'] = round($day['audio'], 2);
            $day['video'] = round($day['video'], 2);
            $day['referral'] = round($day['referral'] ?? 0, 2);
        }
        unset($day);

        return $days;
    }

    /**
     * Top women earners by channel for admin dashboard.
     * Channels: chat, audio, videoMask, videoOpen.
     * Cached — full scan is expensive.
     *
     * @return array{chat: list<array>, audio: list<array>, videoMask: list<array>, videoOpen: list<array>}
     */
    public static function topWomenEarnersByChannel(int $limit = 5): array
    {
        $cacheKey = 'admin_top_earners_v1_'.$limit;

        return Cache::remember($cacheKey, 90, function () use ($limit) {
            $rates = self::womanRates();
            $rpc = (float) self::rates()['rupeesPerCoin'];
            $buckets = [
                'chat' => [],
                'audio' => [],
                'videoMask' => [],
                'videoOpen' => [],
            ];

            TalkUsage::query()
                ->whereNotNull('peer_id')
                ->whereIn('status', ['ended', 'active', 'missed'])
                ->orderBy('id')
                ->select(['id', 'peer_id', 'kind', 'duration_seconds', 'messages_sent', 'meta', 'status'])
                ->chunkById(400, function ($rows) use (&$buckets, $rates, $rpc) {
                    foreach ($rows as $usage) {
                        $peerId = (int) $usage->peer_id;
                        if ($peerId <= 0) {
                            continue;
                        }
                        $kind = (string) $usage->kind;
                        $meta = is_array($usage->meta) ? $usage->meta : [];
                        $channel = null;
                        if ($kind === 'chat') {
                            $channel = 'chat';
                        } elseif ($kind === 'audio') {
                            $channel = 'audio';
                        } elseif ($kind === 'video') {
                            $channel = (($meta['videoStyle'] ?? null) === 'mask') ? 'videoMask' : 'videoOpen';
                        }
                        if (! $channel) {
                            continue;
                        }
                        $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rpc));
                        if ($parts['woman'] <= 0) {
                            continue;
                        }
                        if (! isset($buckets[$channel][$peerId])) {
                            $buckets[$channel][$peerId] = [
                                'earnedInr' => 0.0,
                                'grossInr' => 0.0,
                                'sessions' => 0,
                                'messages' => 0,
                                'seconds' => 0,
                            ];
                        }
                        $buckets[$channel][$peerId]['earnedInr'] += $parts['woman'];
                        $buckets[$channel][$peerId]['grossInr'] += $parts['gross'];
                        $buckets[$channel][$peerId]['sessions']++;
                        $buckets[$channel][$peerId]['messages'] += max(0, (int) $usage->messages_sent);
                        $buckets[$channel][$peerId]['seconds'] += max(0, (int) $usage->duration_seconds);
                    }
                });

            $allPeerIds = [];
            foreach ($buckets as $map) {
                foreach (array_keys($map) as $id) {
                    $allPeerIds[$id] = true;
                }
            }
            $users = empty($allPeerIds)
                ? collect()
                : User::query()
                    ->whereIn('id', array_keys($allPeerIds))
                    ->get(['id', 'name', 'display_name', 'email', 'gender', 'city', 'district', 'dob'])
                    ->keyBy('id');

            $format = static function (array $map) use ($users, $limit): array {
                uasort($map, static fn ($a, $b) => $b['earnedInr'] <=> $a['earnedInr']);
                $out = [];
                $i = 0;
                foreach ($map as $peerId => $row) {
                    if ($i >= $limit) {
                        break;
                    }
                    $u = $users->get($peerId);
                    if (! $u) {
                        continue;
                    }
                    $out[] = [
                        'id' => (string) $u->id,
                        'name' => $u->display_name ?: $u->name,
                        'email' => $u->email,
                        'gender' => $u->gender,
                        'city' => $u->city ?: $u->district,
                        'age' => $u->age,
                        'earnedInr' => round((float) $row['earnedInr'], 2),
                        'grossInr' => round((float) $row['grossInr'], 2),
                        'sessions' => (int) $row['sessions'],
                        'messages' => (int) $row['messages'],
                        'minutes' => round(((int) $row['seconds']) / 60, 2),
                    ];
                    $i++;
                }

                return $out;
            };

            return [
                'chat' => $format($buckets['chat']),
                'audio' => $format($buckets['audio']),
                'videoMask' => $format($buckets['videoMask']),
                'videoOpen' => $format($buckets['videoOpen']),
            ];
        });
    }

    /** Platform-wide gross / woman payout / admin commission (cached). */
    public static function platformRevenueSummary(): array
    {
        return Cache::remember('admin_platform_revenue_v1', 60, function () {
            $rates = self::womanRates();
            $split = self::revenueSplit();
            $rupeesPerCoin = (float) self::rates()['rupeesPerCoin'];
            $gross = 0.0;
            $woman = 0.0;
            $admin = 0.0;

            TalkUsage::query()
                ->whereNotNull('peer_id')
                ->whereIn('status', ['ended', 'active'])
                ->orderBy('id')
                ->select(['id', 'kind', 'duration_seconds', 'messages_sent', 'meta', 'status'])
                ->chunkById(500, function ($rows) use (&$gross, &$woman, &$admin, $rates, $rupeesPerCoin) {
                    foreach ($rows as $usage) {
                        $parts = self::splitGross(self::usageGrossInr($usage, $rates, $rupeesPerCoin));
                        $gross += $parts['gross'];
                        $woman += $parts['woman'];
                        $admin += $parts['admin'];
                    }
                });

            $paidWithdraw = round((float) WithdrawalRequest::where('status', 'paid')->where('amount', '>', 0)->sum('amount'), 2);
            $pendingWithdraw = round((float) WithdrawalRequest::whereIn('status', ['pending', 'approved', 'processing'])->where('amount', '>', 0)->sum('amount'), 2);
            $referralLiability = 0.0;
            if (Schema::hasTable('referrals')) {
                $referralLiability = round((float) DB::table('referrals')->whereNotNull('rewarded_at')->sum('reward_amount_inr'), 2);
            }
            $womanRound = round($woman + $referralLiability, 2);
            $adminRound = round($admin, 2);

            return [
                'grossRevenueInr' => round($gross, 2),
                'womanPayoutInr' => $womanRound,
                'referralRewardsInr' => $referralLiability,
                'adminCommissionInr' => $adminRound,
                'adminEarningInr' => $adminRound,
                'paidWithdrawInr' => $paidWithdraw,
                'pendingWithdrawInr' => $pendingWithdraw,
                // Women can still withdraw this much (share + referrals − already paid − pending requests).
                // Per-user today-hold is applied in earningsPayload; platform view is liability after reservations.
                'availableBalanceInr' => max(0, round($womanRound - $paidWithdraw - $pendingWithdraw, 2)),
                'womanSharePct' => $split['womanSharePct'],
                'adminCommissionPct' => $split['adminCommissionPct'],
            ];
        });
    }

    public static function forgetAdminMoneyCaches(): void
    {
        self::$ratesMemo = null;
        Cache::forget('admin_platform_revenue_v1');
        Cache::forget('admin_top_earners_v1_5');
        Cache::forget('admin_stats_light_v3');
        Cache::forget('admin_stats_full_v3');
    }

    private static function formatDurationLabel(int $seconds): string
    {
        $m = intdiv($seconds, 60);
        $s = $seconds % 60;

        return sprintf('%d:%02d', $m, $s);
    }

    /** Total INR earning for a woman from paid chats/calls with her as peer. */
    public static function womanTotalEarningsInr(User $user): float
    {
        if (! self::canShowEarnings($user)) {
            return 0.0;
        }

        return self::womanEarningsLedger($user)['total'];
    }

    public static function withdrawalTotals(User $user): array
    {
        // Video-verification rows use amount 0 and must never reserve/consume earnings.
        $paid = (float) WithdrawalRequest::query()
            ->where('user_id', $user->id)
            ->where('status', 'paid')
            ->where('amount', '>', 0)
            ->sum('amount');

        $pending = (float) WithdrawalRequest::query()
            ->where('user_id', $user->id)
            ->whereIn('status', ['pending', 'approved', 'processing'])
            ->where('amount', '>', 0)
            ->sum('amount');

        return [
            'transferred' => round($paid, 2),
            'pending' => round($pending, 2),
        ];
    }

    public static function earningsPayload(User $user, bool $forAdmin = false, ?array $ledger = null): array
    {
        $show = self::canShowEarnings($user);
        $compute = $forAdmin
            ? (self::isWoman($user) && ((bool) $user->earning_joined || $show))
            : $show;
        // Admin can inspect any woman's talk ledger even before bank details are set.
        if ($forAdmin && self::isWoman($user)) {
            $compute = true;
        }
        $emptyLedger = [
            'total' => 0.0,
            'grossTotal' => 0.0,
            'adminCommissionTotal' => 0.0,
            'split' => self::revenueSplit(),
            'breakdown' => ['chat' => 0.0, 'audio' => 0.0, 'video' => 0.0, 'referral' => 0.0],
            'grossBreakdown' => ['chat' => 0.0, 'audio' => 0.0, 'video' => 0.0],
            'adminBreakdown' => ['chat' => 0.0, 'audio' => 0.0, 'video' => 0.0],
            'stats' => [
                'chatSessions' => 0,
                'messages' => 0,
                'audioCalls' => 0,
                'videoCalls' => 0,
                'audioMinutes' => 0.0,
                'videoMinutes' => 0.0,
            ],
            'items' => [],
        ];
        $ledger = $compute ? ($ledger ?? self::womanEarningsLedger($user)) : $emptyLedger;
        $withdrawals = self::withdrawalTotals($user);
        // Today's IST earnings stay locked until the calendar day ends (after 11:59 PM).
        $heldToday = ($forAdmin || $show) ? self::todayHeldEarningsInr($ledger['days'] ?? []) : 0.0;
        $available = max(0, round(
            $ledger['total'] - $withdrawals['transferred'] - $withdrawals['pending'] - $heldToday,
            2
        ));

        return [
            'showEarnings' => $forAdmin ? $compute : $show,
            'totalEarningsInr' => $ledger['total'],
            ...($forAdmin ? [] : [
                'todayEarningsInr' => $show ? self::todayEarningsInr($user, $ledger['days'] ?? []) : 0.0,
            ]),
            'grossRevenueInr' => $ledger['grossTotal'] ?? 0.0,
            'adminCommissionInr' => $ledger['adminCommissionTotal'] ?? 0.0,
            'transferredInr' => $withdrawals['transferred'],
            'pendingWithdrawInr' => $withdrawals['pending'],
            'heldTodayInr' => ($forAdmin || $show) ? $heldToday : 0.0,
            'availableInr' => ($forAdmin || $show) ? $available : 0.0,
            'minWithdrawInr' => self::minWithdrawInr(),
            'currency' => 'INR',
            'rates' => self::womanRates(),
            'split' => $ledger['split'] ?? self::revenueSplit(),
            'breakdown' => $ledger['breakdown'],
            'grossBreakdown' => $ledger['grossBreakdown'] ?? ['chat' => 0.0, 'audio' => 0.0, 'video' => 0.0],
            'adminBreakdown' => $ledger['adminBreakdown'] ?? ['chat' => 0.0, 'audio' => 0.0, 'video' => 0.0],
            'stats' => $ledger['stats'],
            'items' => $forAdmin ? ($ledger['items'] ?? []) : [],
            'days' => $forAdmin ? ($ledger['days'] ?? []) : [],
            'bank' => [
                'legalName' => $user->legal_name,
                'bankName' => $user->bank_name,
                'accountNumber' => $user->account_number,
                'ifsc' => $user->ifsc,
            ],
        ];
    }

    /**
     * Net INR earned on the current India calendar day (still settling — not withdrawable yet).
     *
     * @param  list<array<string, mixed>>  $days
     */
    public static function todayHeldEarningsInr(array $days): float
    {
        $today = now('Asia/Kolkata')->toDateString();
        foreach ($days as $day) {
            if (($day['date'] ?? '') === $today) {
                return round((float) ($day['total'] ?? 0), 2);
            }
        }

        return 0.0;
    }

    public static function todayEarningsInr(User $user, ?array $days = null): float
    {
        if ($days === null) {
            if (! self::canShowEarnings($user)) {
                return 0.0;
            }
            $days = self::womanEarningsLedger($user)['days'];
        }
        $start = now('Asia/Kolkata')->startOfDay();
        $today = $start->toDateString();
        $callEarnings = 0.0;
        foreach ($days as $day) {
            if ($day['date'] === $today) {
                $callEarnings = $day['audio'] + $day['video'];
                break;
            }
        }

        // Date chat earnings by wallet charge time. Image/voice rows are often
        // purged after view/playback, so prefer meta.earnerId and only fall back
        // to the live message + conversation when the row still exists.
        $earnerId = (int) $user->id;
        // Compare in app timezone wall-clock (same as Eloquent timestamps), not UTC
        // strings — evening IST charges were dropping out of "today" after 18:30 UTC.
        $dayStart = $start->copy()->timezone(config('app.timezone'));
        $dayEnd = $start->copy()->addDay()->timezone(config('app.timezone'));
        $transactions = CoinTransaction::query()
            ->where('reference_type', 'message')
            ->whereIn('type', ['message', 'message_image', 'message_voice'])
            ->where('amount', '<', 0)
            ->where('created_at', '>=', $dayStart)
            ->where('created_at', '<', $dayEnd)
            ->get(['id', 'user_id', 'amount', 'reference_id', 'meta']);

        $messageIds = $transactions
            ->filter(function (CoinTransaction $tx) use ($earnerId) {
                $meta = is_array($tx->meta) ? $tx->meta : [];

                return (int) ($meta['earnerId'] ?? 0) !== $earnerId && (int) ($tx->reference_id ?? 0) > 0;
            })
            ->pluck('reference_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        $messages = empty($messageIds)
            ? collect()
            : Message::query()
                ->whereIn('id', $messageIds)
                ->get(['id', 'sender_id', 'conversation_id'])
                ->keyBy('id');

        $conversationIds = $messages->pluck('conversation_id')->unique()->filter()->values()->all();
        $conversations = empty($conversationIds)
            ? collect()
            : Conversation::query()
                ->whereIn('id', $conversationIds)
                ->get(['id', 'user_one_id', 'user_two_id'])
                ->keyBy('id');

        $chargeAmounts = [];
        foreach ($transactions as $tx) {
            $meta = is_array($tx->meta) ? $tx->meta : [];
            if ((int) ($meta['earnerId'] ?? 0) === $earnerId) {
                $chargeAmounts[] = (float) $tx->amount;

                continue;
            }

            $message = $messages->get((int) ($tx->reference_id ?? 0));
            if (! $message || (int) $message->sender_id === $earnerId) {
                continue;
            }
            if ((int) $tx->user_id !== (int) $message->sender_id) {
                continue;
            }
            $conversation = $conversations->get((int) $message->conversation_id);
            if (! $conversation) {
                continue;
            }
            if ((int) $conversation->user_one_id !== $earnerId && (int) $conversation->user_two_id !== $earnerId) {
                continue;
            }
            $chargeAmounts[] = (float) $tx->amount;
        }

        $rupeesPerCoin = (float) self::rates()['rupeesPerCoin'];
        $chatEarnings = collect($chargeAmounts)
            ->sum(fn ($amount) => self::splitGross(abs((float) $amount) * $rupeesPerCoin)['woman']);

        return round($callEarnings + $chatEarnings, 2);
    }
}
