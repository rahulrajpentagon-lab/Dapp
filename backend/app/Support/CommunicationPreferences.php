<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

class CommunicationPreferences
{
    /**
     * Normalize chat/voice/video flags and enforce at least one enabled option.
     *
     * @param  array{chat?: mixed, voice?: mixed, video?: mixed}  $input
     * @return array{chat: bool, voice: bool, video: bool}
     */
    public static function normalize(array $input, ?User $user = null): array
    {
        $chat = array_key_exists('chat', $input)
            ? (bool) $input['chat']
            : (bool) ($user?->chat_enabled ?? true);
        $voice = array_key_exists('voice', $input)
            ? (bool) $input['voice']
            : (bool) ($user?->voice_enabled ?? false);
        $video = array_key_exists('video', $input)
            ? (bool) $input['video']
            : (bool) ($user?->video_enabled ?? false);

        if (! $chat && ! $voice && ! $video) {
            throw ValidationException::withMessages([
                'chat' => 'Please keep at least one communication option enabled.',
            ]);
        }

        return [
            'chat' => $chat,
            'voice' => $voice,
            'video' => $video,
        ];
    }

    /** @return array{chat_enabled: bool, voice_enabled: bool, video_enabled: bool} */
    public static function columns(array $normalized): array
    {
        return [
            'chat_enabled' => $normalized['chat'],
            'voice_enabled' => $normalized['voice'],
            'video_enabled' => $normalized['video'],
        ];
    }

    public static function denyIfUnavailable(User $peer, string $channel): ?JsonResponse
    {
        $channel = match ($channel) {
            'audio', 'voice', 'call' => 'voice',
            'video' => 'video',
            'message', 'chat', 'image', 'voice_note' => 'chat',
            default => $channel,
        };

        $allowed = match ($channel) {
            'voice' => (bool) $peer->voice_enabled,
            'video' => (bool) $peer->video_enabled,
            'chat' => (bool) $peer->chat_enabled,
            default => true,
        };

        if ($allowed) {
            return null;
        }

        $label = match ($channel) {
            'voice' => 'audio calls',
            'video' => 'video calls',
            default => 'messages',
        };

        return response()->json([
            'message' => "This member is not accepting {$label} right now.",
            'code' => 'communication_unavailable',
            'channel' => $channel,
        ], 403);
    }
}
