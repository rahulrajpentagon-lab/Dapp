<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TalkPayment extends Model
{
    protected $fillable = [
        'user_id',
        'plan_key',
        'amount',
        'currency',
        'demo',
        'status',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'demo' => 'boolean',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function usages(): HasMany
    {
        return $this->hasMany(TalkUsage::class);
    }
}
