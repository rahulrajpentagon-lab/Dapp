<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Rating extends Model
{
    protected $fillable = [
        'rater_id',
        'ratee_id',
        'call_session_id',
        'stars',
    ];

    protected $casts = [
        'stars' => 'integer',
        'call_session_id' => 'integer',
    ];

    public function rater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rater_id');
    }

    public function ratee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'ratee_id');
    }

    /** Recompute cached avg/count on the ratee. */
    public static function refreshUserStats(int $userId): void
    {
        $avg = static::query()->where('ratee_id', $userId)->avg('stars');
        $count = static::query()->where('ratee_id', $userId)->count();
        User::where('id', $userId)->update([
            'rating_avg' => $avg !== null ? round((float) $avg, 2) : null,
            'rating_count' => $count,
        ]);
    }
}
