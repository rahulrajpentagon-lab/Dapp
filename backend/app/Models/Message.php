<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Message extends Model
{
    protected $fillable = [
        'conversation_id',
        'sender_id',
        'type',
        'body',
        'meta',
        'is_read',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'is_read' => 'boolean',
            'meta' => 'array',
            'expires_at' => 'datetime',
        ];
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_id');
    }

    /** Shape expected by website + mobile chat UIs. */
    public function toChatArray(int $viewerId): array
    {
        $type = $this->type ?: 'text';
        $meta = is_array($this->meta) ? $this->meta : [];

        $fromMe = (int) $this->sender_id === (int) $viewerId;

        $imagePayload = null;
        if ($type === 'image') {
            $viewedAt = $meta['viewed_at'] ?? null;
            $expiredForRecipient = ! $fromMe && (
                ! empty($meta['deleted_for_recipient'])
                || ($this->expires_at && $this->expires_at->isPast())
            );
            // Sender always sees their own photo; receivers unlock via view-image until TTL ends.
            $unlocked = ! $expiredForRecipient && ($fromMe || filled($viewedAt));
            $path = is_string($meta['path'] ?? null) ? $meta['path'] : null;
            $imageUrl = $unlocked
                ? (is_string($meta['url'] ?? null) && $meta['url'] !== ''
                    ? $meta['url']
                    : ($path ? User::publicMediaUrl($path) : null))
                : null;
            $imagePayload = [
                'locked' => ! $unlocked,
                'url' => $imageUrl,
                'path' => $path,
                'viewedAt' => is_string($viewedAt) ? $viewedAt : null,
            ];
        }

        $voicePayload = null;
        if ($type === 'voice') {
            $path = is_string($meta['path'] ?? null) ? $meta['path'] : null;
            $playbacks = (int) ($meta['playbacks'] ?? 0);
            $voicePayload = [
                'url' => $path ? User::publicMediaUrl($path) : null,
                'durationMs' => (int) ($meta['durationMs'] ?? 0),
                'playbacks' => $playbacks,
            ];
        }

        $deletedFromRecipient = $fromMe && (
            ! empty($meta['deleted_for_recipient'])
            || (! empty($meta['viewed_at']) && $this->expires_at && $this->expires_at->isPast())
        );

        return [
            'id' => $this->id,
            'from' => $fromMe ? 'me' : 'them',
            'type' => $type,
            'text' => $type === 'image' && trim((string) $this->body) === ''
                ? 'Photo'
                : ($type === 'voice' && trim((string) $this->body) === '' ? 'Voice message' : $this->body),
            'time' => $this->created_at
                ?->timezone(config('app.timezone'))
                ?->format('g:i A') ?: '',
            // UTC Zulu without microseconds — Date.parse must accept this on every client.
            'expiresAt' => $this->expires_at
                ?->clone()
                ->utc()
                ->format('Y-m-d\TH:i:s\Z'),
            // WhatsApp-style: single tick once saved; blue double when peer has read.
            'read' => $fromMe ? (bool) $this->is_read : null,
            'image' => $imagePayload,
            'voice' => $voicePayload,
            'deletedFromRecipient' => $deletedFromRecipient ?: null,
            'call' => $type === 'call' ? [
                'kind' => $meta['kind'] ?? 'audio',
                'status' => $meta['status'] ?? 'ended',
                'durationSeconds' => (int) ($meta['durationSeconds'] ?? 0),
                'callSessionId' => $meta['callSessionId'] ?? null,
            ] : null,
        ];
    }

    public static function formatCallBody(string $kind, string $status, int $durationSeconds): string
    {
        $label = $kind === 'video' ? 'Video call' : 'Voice call';
        if ($status === 'missed' || $durationSeconds <= 0) {
            return $status === 'missed' ? "Missed {$label}" : "{$label} · No answer";
        }

        $m = intdiv($durationSeconds, 60);
        $s = $durationSeconds % 60;

        return sprintf('%s · %d:%02d', $label, $m, $s);
    }
}
