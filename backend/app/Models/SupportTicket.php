<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SupportTicket extends Model
{
    public const STATUSES = [
        'open',
        'in_progress',
        'awaiting_user',
        'resolved',
        'closed',
    ];

    protected $fillable = [
        'reference',
        'user_id',
        'contact_email',
        'subject',
        'description',
        'fingerprint',
        'status',
        'last_admin_response',
        'chat_user_key',
        'category',
        'priority',
        'assigned_admin',
        'user_read_reply_id',
        'admin_read_reply_id',
        'unread_user',
        'unread_admin',
        'last_message_at',
        'first_request_at',
        'first_response_at',
        'waiting_since',
        'resolved_at',
        'last_message_preview',
    ];

    protected function casts(): array
    {
        return [
            'last_message_at' => 'datetime', 'first_request_at' => 'datetime', 'first_response_at' => 'datetime',
            'waiting_since' => 'datetime', 'resolved_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function replies(): HasMany
    {
        return $this->hasMany(SupportTicketReply::class)->orderBy('id');
    }

    public static function label(string $status): string
    {
        return match ($status) {
            'in_progress' => 'In Progress',
            'awaiting_user' => 'Awaiting User Response',
            'resolved' => 'Resolved',
            'closed' => 'Closed',
            default => 'Open',
        };
    }

    public static function fingerprint(string $subject, string $description): string
    {
        $subject = mb_strtolower(trim($subject));
        $description = mb_strtolower(trim(preg_replace("/\s+/u", ' ', $description) ?? $description));

        return hash('sha256', $subject.'|'.$description);
    }

    public function toClientArray(bool $withReplies = false): array
    {
        $row = [
            'id' => $this->id,
            'reference' => $this->reference,
            'email' => $this->contact_email,
            'subject' => $this->subject,
            'description' => $this->description,
            'status' => $this->status,
            'statusLabel' => self::label($this->status),
            'adminResponse' => $this->last_admin_response,
            'createdAt' => optional($this->created_at)->toIso8601String(),
            'updatedAt' => optional($this->updated_at)->toIso8601String(),
        ];

        if ($withReplies) {
            $replies = $this->relationLoaded('replies') ? $this->replies : $this->replies()->get();
            $row['replies'] = $replies->map(fn (SupportTicketReply $reply) => $reply->toClientArray())->values()->all();
        }

        return $row;
    }

    public function toAdminArray(bool $withReplies = false): array
    {
        $user = $this->relationLoaded('user') ? $this->user : $this->user()->first();

        return array_merge($this->toClientArray($withReplies), [
            'user' => $user ? [
                'id' => (string) $user->id,
                'name' => $user->display_name ?: $user->name,
                'email' => $user->email,
            ] : null,
        ]);
    }
}
