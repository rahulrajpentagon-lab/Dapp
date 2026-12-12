<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Report extends Model
{
    public const SAFETY_REASONS = ['suspected_underage', 'child_grooming', 'child_exploitation', 'child_safety'];
    public const REVIEW_REASONS = [...self::SAFETY_REASONS, 'inappropriate_content', 'inappropriate'];
    public const STATUSES = ['new', 'investigating', 'escalated', 'resolved', 'dismissed'];

    public static function urgentOpenCount(): int
    {
        return self::query()->where('priority', 'urgent')->whereIn('status', ['new', 'investigating'])->count();
    }

    protected $fillable = [
        'reporter_id',
        'reported_user_id',
        'reason',
        'details',
        'priority',
        'message_id',
    ];

    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reporter_id');
    }

    public function reported(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_user_id');
    }
}
