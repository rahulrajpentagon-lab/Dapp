<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WithdrawalRequest extends Model
{
    protected $fillable = [
        'user_id',
        'amount',
        'status',
        'gateway',
        'gateway_reference_id',
        'gateway_payout_id',
        'idempotency_key',
        'gateway_status',
        'gateway_updated_at',
        'utr',
        'failure_reason',
        'bank_snapshot',
        'settlement_allocations',
        'verification_challenge',
        'verification_video_path',
        'verification_digits',
        'note',
        'admin_note',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'float',
            'bank_snapshot' => 'array',
            'settlement_allocations' => 'array',
            'verification_digits' => 'array',
            'processed_at' => 'datetime',
            'gateway_updated_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function toArraySummary(): array
    {
        return [
            'id' => $this->id,
            'amount' => round((float) $this->amount, 2),
            'status' => $this->status,
            'gateway' => $this->gateway,
            'gatewayReferenceId' => $this->gateway_reference_id,
            'gatewayPayoutId' => $this->gateway_payout_id,
            'gatewayStatus' => $this->gateway_status,
            'gatewayUpdatedAt' => optional($this->gateway_updated_at)->toIso8601String(),
            'utr' => $this->utr,
            'failureReason' => $this->failure_reason,
            'note' => $this->note,
            'adminNote' => $this->admin_note,
            'bank' => $this->bank_snapshot,
            'settlementAllocations' => $this->settlement_allocations,
            'requestedAt' => optional($this->created_at)->toIso8601String(),
            'processedAt' => optional($this->processed_at)->toIso8601String(),
            'time' => optional($this->created_at)?->diffForHumans(),
        ];
    }
}
