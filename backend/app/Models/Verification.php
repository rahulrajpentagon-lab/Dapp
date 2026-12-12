<?php

namespace App\Models;

use App\Services\GenderVerificationService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Verification extends Model
{
    protected $fillable = [
        'user_id',
        'status',
        'source',
        'campaign_id',
        'request_id',
        'detected_gender',
        'video_path',
        'snapshot_path',
        'duration_seconds',
        'meta',
        'verified_at',
        'reviewed_by',
    ];

    protected function casts(): array
    {
        return [
            'meta' => 'array',
            'verified_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Admin / API media payload for one verification attempt. */
    public function toAdminMediaArray(): array
    {
        $videoPath = $this->video_path;
        $snapPath = $this->snapshot_path;
        // Older rows mistakenly stored a JPEG under video_path — surface it as snapshot.
        if ($videoPath && preg_match('/\.(jpe?g|png|gif|webp)$/i', $videoPath)) {
            if (! $snapPath) {
                $snapPath = $videoPath;
            }
            $videoPath = null;
        }
        $meta = is_array($this->meta) ? $this->meta : [];

        $source = (string) ($this->source ?: ($meta['source'] ?? 'onboarding'));

        return [
            'id' => $this->id,
            'status' => $this->status,
            'source' => $source,
            'sourceLabel' => GenderVerificationService::sourceLabel($source),
            'videoUrl' => User::publicMediaUrl($videoPath),
            'snapshotUrl' => User::publicMediaUrl($snapPath),
            'hasVideo' => (bool) $videoPath,
            'hasSnapshot' => (bool) $snapPath,
            'detectedGender' => $this->detected_gender,
            'durationSeconds' => $this->duration_seconds,
            'verifiedAt' => optional($this->verified_at)->toIso8601String(),
            'createdAt' => optional($this->created_at)->toIso8601String(),
            'reviewedBy' => $this->reviewed_by,
            'digits' => $meta['digits'] ?? null,
            'genderConfidence' => $meta['genderConfidence'] ?? null,
            'faceScore' => isset($meta['faceScore']) ? (int) $meta['faceScore'] : null,
            'estimatedAge' => $meta['estimatedAge'] ?? null,
            'rejectReason' => $meta['rejectReason'] ?? null,
            'liveHuman' => $meta['liveHuman'] ?? null,
        ];
    }
}
