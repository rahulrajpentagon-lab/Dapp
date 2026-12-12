<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ExpoPushService
{
    /**
     * Send a high-priority Expo push to a user (works when the app is backgrounded/closed).
     *
     * @param  array<string, mixed>  $data
     */
    public static function sendToUser(User $user, string $title, string $body, array $data = [], string $channelId = 'default'): void
    {
        $settings = is_array($user->settings) ? $user->settings : [];
        if (! empty($settings['doNotDisturb'])) {
            return;
        }

        $token = trim((string) ($user->expo_push_token ?? ''));
        if ($token === '' || ! self::looksLikeExpoToken($token)) {
            return;
        }

        self::send([$token], $title, $body, $data, $channelId);
    }

    /**
     * @param  list<string>  $tokens
     * @param  array<string, mixed>  $data
     */
    public static function send(array $tokens, string $title, string $body, array $data = [], string $channelId = 'default'): void
    {
        $messages = [];
        $validTokens = [];
        foreach ($tokens as $token) {
            $token = trim((string) $token);
            if ($token === '' || ! self::looksLikeExpoToken($token)) {
                continue;
            }
            $messages[] = [
                'to' => $token,
                'sound' => 'default',
                'title' => $title,
                'body' => $body,
                'data' => $data,
                'priority' => 'high',
                'channelId' => $channelId,
            ];
            $validTokens[] = $token;
        }

        if ($messages === []) {
            return;
        }

        try {
            $response = Http::timeout(8)
                ->acceptJson()
                ->asJson()
                ->post('https://exp.host/--/api/v2/push/send', $messages);

            if (! $response->successful()) {
                Log::warning('Expo push failed', [
                    'status' => $response->status(),
                    'response' => $response->json(),
                ]);
                return;
            }

            // Expo can return HTTP 200 while individual tickets contain errors
            // (for example, missing FCM V1 credentials or a stale device token).
            $tickets = $response->json('data');
            if (! is_array($tickets)) {
                Log::warning('Expo push returned an unexpected response', [
                    'response' => $response->json(),
                ]);
                return;
            }

            foreach ($tickets as $index => $ticket) {
                if (! is_array($ticket) || ($ticket['status'] ?? null) !== 'error') {
                    continue;
                }

                $details = is_array($ticket['details'] ?? null) ? $ticket['details'] : [];
                $errorCode = (string) ($details['error'] ?? $ticket['message'] ?? 'UnknownError');
                Log::warning('Expo push ticket failed', [
                    'code' => $errorCode,
                    'message' => (string) ($ticket['message'] ?? ''),
                    'channel' => $channelId,
                ]);

                if ($errorCode === 'DeviceNotRegistered' && isset($validTokens[$index])) {
                    User::query()
                        ->where('expo_push_token', $validTokens[$index])
                        ->update(['expo_push_token' => null]);
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Expo push exception: '.$e->getMessage());
        }
    }

    public static function looksLikeExpoToken(string $token): bool
    {
        return (bool) preg_match('/^(ExponentPushToken|ExpoPushToken)\[.+\]$/', $token);
    }
}
