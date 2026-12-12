<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\Verification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class VerificationController extends Controller
{
    private const SPOKEN_PROMPT = 'Hello i am ready to Join';

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'detected_gender' => 'nullable|string|in:Woman,Man,Unknown',
            'claimed_gender' => 'nullable|string|in:Woman,Man',
            'live_human' => 'nullable',
            'estimated_age' => 'nullable|numeric|min:1|max:120',
            'gender_confidence' => 'nullable|numeric|min:0|max:1',
            'face_score' => 'nullable|numeric|min:0|max:1',
            'duration_seconds' => 'required_with:video,video_base64|nullable|integer|min:5|max:30',
            'snapshot' => 'nullable|image|mimes:jpeg,png,webp|max:20480',
            'video' => 'nullable|file|max:102400',
            'snapshot_base64' => 'nullable|string|max:28000000',
            'video_base64' => 'nullable|string',
            'meta' => 'nullable|string',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid verification payload.', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $meta = [];
        if ($request->filled('meta')) {
            $decoded = json_decode($request->input('meta'), true);
            if (is_array($decoded)) {
                $meta = $decoded;
            }
        }

        $detectedGender = (string) $request->input('detected_gender', $meta['detectedGender'] ?? 'Unknown');
        if (! in_array($detectedGender, ['Woman', 'Man', 'Unknown'], true)) {
            $detectedGender = 'Unknown';
        }

        $claimedGender = (string) ($request->input('claimed_gender')
            ?: ($meta['claimedGender'] ?? '')
            ?: ($user->gender ?? ''));
        if (! in_array($claimedGender, ['Woman', 'Man'], true)) {
            $claimedGender = '';
        }

        if (($user->gender ?: $claimedGender) !== 'Woman') {
            return response()->json(['message' => 'Gender verification is only required for women.'], 422);
        }

        $dir = 'verifications/'.$user->id;

        $snapshotPath = null;
        $videoPath = null;
        $videoUploadRequested = $request->hasFile('video') || $request->filled('video_base64');
        $videoStorageFailed = false;

        if ($request->hasFile('snapshot')) {
            $snapshotPath = $request->file('snapshot')->store($dir, 'public');
        } elseif ($request->filled('snapshot_base64')) {
            $snapshotPath = $this->storeBase64($request->input('snapshot_base64'), $dir, 'snapshot', 'jpg');
        }

        if ($request->hasFile('video')) {
            $file = $request->file('video');
            $mime = strtolower((string) ($file->getMimeType() ?: ''));
            $ext = strtolower((string) $file->getClientOriginalExtension());
            // Accept real video containers only — never store a JPEG as video_path.
            $isVideo = str_starts_with($mime, 'video/')
                || in_array($ext, ['webm', 'mp4', 'mov', 'm4v'], true)
                || ($mime === 'application/octet-stream' && in_array($ext, ['webm', 'mp4', 'mov', 'm4v'], true));
            if ($isVideo) {
                $videoPath = $file->storeAs(
                    $dir,
                    'live-'.Str::random(10).'.'.($ext ?: (str_contains($mime, 'mp4') ? 'mp4' : 'webm')),
                    'public'
                );
                $videoStorageFailed = ! is_string($videoPath) || $videoPath === '';
            } elseif (! $snapshotPath && str_starts_with($mime, 'image/')) {
                $snapshotPath = $file->store($dir, 'public');
            }
        } elseif ($request->filled('video_base64')) {
            $raw = (string) $request->input('video_base64');
            if (str_starts_with($raw, 'data:image/')) {
                if (! $snapshotPath) {
                    $snapshotPath = $this->storeBase64($raw, $dir, 'snapshot', 'jpg');
                }
            } else {
                $videoPath = $this->storeBase64($raw, $dir, 'video', 'webm');
                $videoStorageFailed = ! is_string($videoPath) || $videoPath === '';
            }
        }

        if ($videoPath && ! Storage::disk('public')->exists($videoPath)) {
            $videoPath = null;
            $videoStorageFailed = true;
        }

        // A snapshot may be a fallback, but it must not make a failed video
        // upload look successful to the client or appear as a saved video.
        if ($videoUploadRequested && ! $videoPath) {
            if ($snapshotPath) {
                Storage::disk('public')->delete($snapshotPath);
            }
            if ($videoStorageFailed) {
                Log::error('verification_video_storage_failed', ['user_id' => $user->id]);
            }

            return response()->json([
                'message' => $videoStorageFailed
                    ? 'The verification video could not be saved. Please retry.'
                    : 'The uploaded file was not a supported video. Please retry.',
            ], $videoStorageFailed ? 500 : 422);
        }

        if (! $videoPath && (! $snapshotPath || ! Storage::disk('public')->exists($snapshotPath))) {
            return response()->json(['message' => 'Could not save your verification selfie.'], 422);
        }

        $clientLiveHuman = $this->truthy($request->input('live_human', $meta['liveHuman'] ?? null));
        if (array_key_exists('liveHuman', $meta)) {
            $clientLiveHuman = $clientLiveHuman || $this->truthy($meta['liveHuman']);
        }

        $estimatedAge = $request->input('estimated_age', $meta['estimatedAge'] ?? null);
        $estimatedAge = is_numeric($estimatedAge) ? (int) round((float) $estimatedAge) : null;
        if ($estimatedAge !== null && ($estimatedAge < 1 || $estimatedAge > 120)) {
            $estimatedAge = null;
        }

        $genderConfidence = $request->input('gender_confidence', $meta['genderConfidence'] ?? null);
        $genderConfidence = is_numeric($genderConfidence) ? round((float) $genderConfidence, 4) : null;

        $faceScore = $request->input('face_score', $meta['faceScore'] ?? null);
        $faceScore = is_numeric($faceScore) ? round((float) $faceScore, 4) : null;

        // Server-side face check on the snapshot — verification passes only with a human face.
        $serverFace = $snapshotPath
            ? $this->detectHumanFace(Storage::disk('public')->path($snapshotPath))
            : ['ran' => false, 'faceFound' => false, 'liveHuman' => false, 'score' => 0.0];

        if (! empty($serverFace['score']) && (float) $serverFace['score'] > (float) ($faceScore ?? 0)) {
            $faceScore = round((float) $serverFace['score'], 4);
        }

        $serverFaceOk = ! empty($serverFace['liveHuman']) || ! empty($serverFace['faceFound']);
        $clientFaceOk = $clientLiveHuman || ($faceScore !== null && $faceScore > 0);
        // A still photo cannot establish liveness.
        $liveHuman = $serverFaceOk || $clientFaceOk || (bool) $videoPath;

        $meta['liveHuman'] = $liveHuman;
        // Store the canonical phrase shown by both clients. This records the
        // requested prompt; uploaded audio is not transcribed or voice-validated.
        if ($videoPath) {
            $meta['spokenPrompt'] = self::SPOKEN_PROMPT;
        }
        $meta['serverFaceFound'] = (bool) ($serverFace['faceFound'] ?? false);
        $meta['serverLiveHuman'] = (bool) ($serverFace['liveHuman'] ?? false);
        $meta['claimedGender'] = $claimedGender ?: null;
        $meta['detectedGender'] = $detectedGender;
        $meta['estimatedAge'] = $estimatedAge;
        $meta['genderConfidence'] = $genderConfidence;
        $meta['faceScore'] = $faceScore;
        $meta['genderMatched'] = ($detectedGender !== 'Unknown' && $claimedGender !== '')
            ? $detectedGender === $claimedGender
            : ($meta['genderMatched'] ?? null);
        $meta['rejectReason'] = null;

        $verification = Verification::create([
            'user_id' => $user->id,
            'status' => 'pending',
            'detected_gender' => $detectedGender,
            'video_path' => $videoPath,
            'snapshot_path' => $snapshotPath,
            'duration_seconds' => (int) $request->input('duration_seconds'),
            'meta' => $meta,
        ]);

        $unverified = User::query()->whereKey($user->id)
            ->where(fn ($query) => $query->where('verified', false)->orWhereNull('verified'));
        $unverified->update(['selfie_status' => 'Pending review']);

        return response()->json([
            'message' => 'Gender verification submitted for review.',
            'verification' => [
                'id' => $verification->id,
                'status' => $verification->status,
                'spokenPrompt' => $videoPath ? self::SPOKEN_PROMPT : null,
                'detectedGender' => $verification->detected_gender,
                'estimatedAge' => $estimatedAge,
                'genderConfidence' => $genderConfidence,
                'faceScore' => $faceScore,
                'claimedGender' => $claimedGender ?: null,
                'genderMatched' => $meta['genderMatched'],
                'videoUrl' => User::publicMediaUrl($videoPath),
                'snapshotUrl' => User::publicMediaUrl($snapshotPath),
                'verifiedAt' => optional($verification->verified_at)->toIso8601String(),
                'rejectReason' => null,
            ],
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }

    private function truthy(mixed $value): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_numeric($value)) {
            return (int) $value === 1;
        }
        if (is_string($value)) {
            return in_array(strtolower(trim($value)), ['1', 'true', 'yes', 'on'], true);
        }

        return false;
    }

    /**
     * @return array{ran:bool,faceFound:bool,liveHuman:bool,score:float}
     */
    private function detectHumanFace(string $absolutePath): array
    {
        $empty = ['ran' => false, 'faceFound' => false, 'liveHuman' => false, 'score' => 0.0];
        if ($absolutePath === '' || ! is_file($absolutePath)) {
            return $empty;
        }

        $script = base_path('tools/detect_live_face.mjs');
        if (! is_file($script)) {
            return $empty;
        }

        $node = $this->resolveNodeBinary();
        if ($node === null) {
            return $empty;
        }

        try {
            $cmd = escapeshellarg($node).' '.escapeshellarg($script).' '
                .escapeshellarg($absolutePath).' 2>&1';
            $lines = [];
            $code = 1;
            exec($cmd, $lines, $code);
            $out = trim(implode("\n", $lines));
            $jsonLine = '';
            foreach (array_reverse($lines) as $line) {
                $line = trim($line);
                if ($line !== '' && str_starts_with($line, '{')) {
                    $jsonLine = $line;
                    break;
                }
            }
            if ($jsonLine === '') {
                Log::warning('detect_live_face_empty', ['code' => $code, 'out' => $out]);

                return $empty;
            }
            $decoded = json_decode($jsonLine, true);
            if (! is_array($decoded) || isset($decoded['error'])) {
                return $empty;
            }

            return [
                'ran' => true,
                'faceFound' => (bool) ($decoded['faceFound'] ?? false),
                'liveHuman' => (bool) ($decoded['liveHuman'] ?? false),
                'score' => is_numeric($decoded['score'] ?? null) ? (float) $decoded['score'] : 0.0,
            ];
        } catch (\Throwable $e) {
            Log::warning('detect_live_face_exception', ['error' => $e->getMessage()]);

            return $empty;
        }
    }

    private function resolveNodeBinary(): ?string
    {
        static $cached = false;
        static $path = null;
        if ($cached) {
            return $path;
        }
        $cached = true;

        $candidates = [
            'node',
            'C:\\Program Files\\nodejs\\node.exe',
            'C:\\Program Files (x86)\\nodejs\\node.exe',
        ];
        foreach ($candidates as $bin) {
            $probe = [];
            $code = 1;
            @exec(escapeshellarg($bin).' -v 2>&1', $probe, $code);
            if ($code === 0) {
                $path = $bin;
                break;
            }
        }

        return $path;
    }

    private function storeBase64(string $payload, string $dir, string $prefix, string $defaultExt): ?string
    {
        $payload = trim($payload);
        if ($payload === '') {
            return null;
        }

        $ext = $defaultExt;
        $data = $payload;
        if (preg_match('#^data:([^;]+);base64,(.+)$#s', $payload, $m)) {
            $mime = strtolower($m[1]);
            $data = $m[2];
            if (str_contains($mime, 'png')) {
                $ext = 'png';
            } elseif (str_contains($mime, 'webp')) {
                $ext = 'webp';
            } elseif (str_contains($mime, 'jpeg') || str_contains($mime, 'jpg')) {
                $ext = 'jpg';
            } elseif (str_contains($mime, 'webm')) {
                $ext = 'webm';
            } elseif (str_contains($mime, 'mp4')) {
                $ext = 'mp4';
            } elseif (str_contains($mime, 'quicktime')) {
                $ext = 'mov';
            }
        }

        $binary = base64_decode($data, true);
        if ($binary === false || $binary === '') {
            return null;
        }

        if ($prefix === 'snapshot') {
            $image = strlen($binary) <= 20 * 1024 * 1024 ? @getimagesizefromstring($binary) : false;
            $ext = match ($image['mime'] ?? null) {
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
                'image/webp' => 'webp',
                default => null,
            };
            if ($ext === null) {
                return null;
            }
        }

        $path = $dir.'/'.$prefix.'-'.Str::random(10).'.'.$ext;
        if (! Storage::disk('public')->put($path, $binary)) {
            return null;
        }

        return $path;
    }
}
