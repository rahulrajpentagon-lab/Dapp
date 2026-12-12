<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Conversation extends Model
{
    protected $fillable = ['user_one_id', 'user_two_id', 'last_message_at'];

    protected function casts(): array
    {
        return ['last_message_at' => 'datetime'];
    }

    public function messages(): HasMany
    {
        return $this->hasMany(Message::class);
    }

    public function userOne(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_one_id');
    }

    public function userTwo(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_two_id');
    }

    public function otherUser(int $userId): User
    {
        // Cast — MySQL may return string ids; strict === would wrongly pick "self".
        $me = (int) $userId;
        $one = (int) $this->user_one_id;
        $two = (int) $this->user_two_id;

        if ($one === $me) {
            $other = $this->relationLoaded('userTwo') ? $this->userTwo : $this->userTwo()->first();
        } elseif ($two === $me) {
            $other = $this->relationLoaded('userOne') ? $this->userOne : $this->userOne()->first();
        } else {
            $other = null;
        }

        if (! $other) {
            throw new \RuntimeException('Conversation peer missing for user '.$me);
        }

        return $other;
    }

    public function otherUserId(int $userId): ?int
    {
        $me = (int) $userId;
        $one = (int) $this->user_one_id;
        $two = (int) $this->user_two_id;
        if ($one === $me) {
            return $two > 0 ? $two : null;
        }
        if ($two === $me) {
            return $one > 0 ? $one : null;
        }

        return null;
    }
}
