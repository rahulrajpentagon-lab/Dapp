<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PopupNotificationDismissal extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'popup_notification_id',
        'user_id',
        'seen_at',
        'clicked_at',
    ];

    protected function casts(): array
    {
        return [
            'seen_at' => 'datetime',
            'clicked_at' => 'datetime',
        ];
    }

    public function notification(): BelongsTo
    {
        return $this->belongsTo(PopupNotification::class, 'popup_notification_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
