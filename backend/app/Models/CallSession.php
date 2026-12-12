<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CallSession extends Model
{
    protected $fillable = [
        'caller_id',
        'callee_id',
        'kind',
        'video_style',
        'status',
        'duration_seconds',
        'billed_seconds',
        'coins_charged',
        'rate_per_sec',
        'started_at',
        'ended_at',
        'last_tick_at',
        'signal',
    ];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'last_tick_at' => 'datetime',
            'signal' => 'array',
            'rate_per_sec' => 'float',
            'coins_charged' => 'float',
            'billed_seconds' => 'integer',
            'duration_seconds' => 'integer',
        ];
    }

    public function caller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'caller_id');
    }

    public function callee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'callee_id');
    }

    /**
     * End stale live sessions so Discover availability recovers after crashes.
     * Ringing: 2 minutes without update. Connected: 3 minutes without tick/update.
     */
    public static function sweepStaleBusy(): int
    {
        $ended = 0;

        $ringing = static::query()
            ->where('status', 'started')
            ->whereNull('ended_at')
            ->where('updated_at', '<', now()->subMinutes(2))
            ->get();
        foreach ($ringing as $row) {
            $row->update([
                'status' => 'missed',
                'ended_at' => now(),
                'duration_seconds' => (int) $row->duration_seconds,
            ]);
            $ended++;
        }

        $live = static::query()
            ->where('status', 'connected')
            ->whereNull('ended_at')
            ->where(function ($q) {
                $q->where(function ($q2) {
                    $q2->whereNotNull('last_tick_at')
                        ->where('last_tick_at', '<', now()->subMinutes(3));
                })->orWhere(function ($q2) {
                    $q2->whereNull('last_tick_at')
                        ->where('updated_at', '<', now()->subMinutes(3));
                });
            })
            ->get();
        foreach ($live as $row) {
            $row->update([
                'status' => 'ended',
                'ended_at' => now(),
            ]);
            $ended++;
        }

        return $ended;
    }

    /**
     * User IDs currently on a live audio/video call (ringing or connected).
     *
     * @return list<int>
     */
    public static function busyUserIds(): array
    {
        self::sweepStaleBusy();

        $rows = static::query()
            ->whereIn('status', ['started', 'connected'])
            ->whereNull('ended_at')
            ->where('updated_at', '>=', now()->subMinutes(5))
            ->get(['caller_id', 'callee_id']);

        $ids = [];
        foreach ($rows as $row) {
            $ids[] = (int) $row->caller_id;
            $ids[] = (int) $row->callee_id;
        }

        return array_values(array_unique(array_filter($ids)));
    }

    public static function userIsBusy(int $userId): bool
    {
        if ($userId < 1) {
            return false;
        }
        self::sweepStaleBusy();

        return static::query()
            ->whereIn('status', ['started', 'connected'])
            ->whereNull('ended_at')
            ->where('updated_at', '>=', now()->subMinutes(5))
            ->where(function ($q) use ($userId) {
                $q->where('caller_id', $userId)->orWhere('callee_id', $userId);
            })
            ->exists();
    }
}
