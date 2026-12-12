<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Http\JsonResponse;

/**
 * Access gate — women unlimited (chat + dial free).
 * Men need coins to send messages and to place/answer calls; receiving chat is free.
 */
class TalkAccess
{
    public static function canAccess(User $user, string $action): bool
    {
        if (! CoinBilling::isMan($user)) {
            return true;
        }

        $action = $action === 'call' ? 'audio' : $action;
        $rates = CoinBilling::rates();
        $balance = CoinBilling::balance($user);

        if ($action === 'chat') {
            return $balance + 0.0001 >= (float) $rates['messageCoins'];
        }
        if ($action === 'chat-image') {
            return $balance + 0.0001 >= (float) ($rates['imageMessageCoins'] ?? 30);
        }
        if ($action === 'audio') {
            return $balance + 0.0001 >= (float) $rates['audioCoinsPerSec'] * 10;
        }

        return $balance + 0.0001 >= (float) $rates['videoOpenCoinsPerSec'] * 10;
    }

    public static function bestPlanFor(User $user, string $action): ?string
    {
        return CoinBilling::isMan($user) ? 'coins' : null;
    }

    public static function purchasedPlans(User $user): array
    {
        if (! CoinBilling::isMan($user)) {
            return ['chat', 'audio', 'video-open'];
        }
        if (CoinBilling::balance($user) > 0) {
            return ['coins'];
        }

        return [];
    }

    public static function denyPaymentRequired(string $action = 'chat'): JsonResponse
    {
        $rates = CoinBilling::rates();
        $needed = match ($action) {
            'call', 'audio' => (float) $rates['audioCoinsPerSec'] * 10,
            'video' => (float) $rates['videoOpenCoinsPerSec'] * 10,
            'chat-image' => (float) ($rates['imageMessageCoins'] ?? 3),
            default => (float) $rates['messageCoins'],
        };

        return CoinBilling::denyInsufficient($action, round($needed, 2), 0, false);
    }
}
