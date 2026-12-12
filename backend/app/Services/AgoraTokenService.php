<?php

namespace App\Services;

class AgoraTokenService
{
    public static function configured(): bool
    {
        $appId = trim((string) config('calling.agora.app_id', ''));
        $cert = trim((string) config('calling.agora.app_certificate', ''));

        if ($appId === '' || $cert === '') {
            return false;
        }

        // Reject common template placeholders.
        $placeholders = [
            'your_agora_app_id',
            'your_agora_app_certificate',
            'changeme',
            'xxx',
        ];
        $lowerId = strtolower($appId);
        $lowerCert = strtolower($cert);
        foreach ($placeholders as $p) {
            if ($lowerId === $p || $lowerCert === $p) {
                return false;
            }
        }

        // Agora App ID / certificate are 32-char hex.
        return strlen($appId) === 32 && ctype_xdigit($appId)
            && strlen($cert) === 32 && ctype_xdigit($cert);
    }

    public static function activeProvider(): string
    {
        $wanted = strtolower(trim((string) config('calling.provider', 'agora')));

        // Temporary: Agora-only — do not fall back to WebRTC.
        if ($wanted === 'agora') {
            return 'agora';
        }

        // WebRTC path kept for later re-enable:
        // if ($wanted === 'webrtc' || ($wanted === 'agora' && ! self::configured())) {
        //     return 'webrtc';
        // }

        return 'agora';
    }

    public static function channelForSession(int $sessionId): string
    {
        return 'ixoya_'.$sessionId;
    }

    /**
     * @return array{appId:string,channel:string,token:string,uid:int,expiresIn:int}|null
     */
    public static function joinPayload(int $sessionId, int $uid): ?array
    {
        if (! self::configured()) {
            return null;
        }

        require_once app_path('Services/Agora/RtcTokenBuilder2.php');

        $appId = trim((string) config('calling.agora.app_id'));
        $cert = trim((string) config('calling.agora.app_certificate'));
        $expiry = max(60, (int) config('calling.agora.token_expiry', 3600));
        $channel = self::channelForSession($sessionId);
        $uid = max(1, $uid);

        $token = \RtcTokenBuilder2::buildTokenWithUid(
            $appId,
            $cert,
            $channel,
            $uid,
            \RtcTokenBuilder2::ROLE_PUBLISHER,
            $expiry,
            $expiry,
        );

        if (! is_string($token) || $token === '') {
            return null;
        }

        return [
            'appId' => $appId,
            'channel' => $channel,
            'token' => $token,
            'uid' => $uid,
            'expiresIn' => $expiry,
        ];
    }
}
