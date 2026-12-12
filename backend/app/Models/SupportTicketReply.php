<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupportTicketReply extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'support_ticket_id',
        'author_type',
        'author_user_id',
        'body',
        'status_from',
        'status_to',
        'created_at',
        'internal',
        'admin_actor',
        'request_id',
        'attachment_path',
        'attachment_mime',
        'attachment_kind',
    ];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'internal' => 'boolean',
        ];
    }

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(SupportTicket::class, 'support_ticket_id');
    }

    public function toClientArray(): array
    {
        return [
            'id' => $this->id,
            'authorType' => $this->author_type,
            'body' => $this->body,
            'statusFrom' => $this->status_from,
            'statusTo' => $this->status_to,
            'statusToLabel' => $this->status_to ? SupportTicket::label($this->status_to) : null,
            'createdAt' => optional($this->created_at)->toIso8601String(),
        ];
    }
}
