<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TalkUsage extends Model
{
    protected $fillable = [
        'user_id',
        'peer_id',
        'kind',
        'conversation_id',
        'call_session_id',
        'talk_payment_id',
        'plan_key',
        'status',
        'started_at',
        'ended_at',
        'duration_seconds',
        'message_count',
        'messages_sent',
        'messages_received',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function peer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'peer_id');
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function callSession(): BelongsTo
    {
        return $this->belongsTo(CallSession::class);
    }

    public function payment(): BelongsTo
    {
        return $this->belongsTo(TalkPayment::class, 'talk_payment_id');
    }

    public function toArraySummary(): array
    {
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'status' => $this->status,
            'planKey' => $this->plan_key,
            'peerId' => $this->peer_id,
            'conversationId' => $this->conversation_id,
            'callSessionId' => $this->call_session_id,
            'startedAt' => optional($this->started_at)->toIso8601String(),
            'endedAt' => optional($this->ended_at)->toIso8601String(),
            'durationSeconds' => (int) $this->duration_seconds,
            'messageCount' => (int) $this->message_count,
            'messagesSent' => (int) $this->messages_sent,
            'messagesReceived' => (int) $this->messages_received,
        ];
    }
}
