<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/**
 * Keeps clear originals private whenever public photo masking is enabled.
 * Public cards only receive server-blurred derivatives (or a privacy placeholder).
 */
class PhotoPrivacyService
{
    public const PRIVATE_DIR = 'private-photos';

    /**
     * @return list<string> Absolute URLs safe for public viewers.
     * @param  bool  $lazyGenerate  When true, attempt to generate a missing mask. Public
     *                              profile reads should leave this false to avoid blocking UI.
     */
    public function publicCardPhotoUrls(User $user, bool $lazyGenerate = false): array
    {
        $paths = array_values(array_filter($user->photos ?? [], fn ($p) => is_string($p) && $p !== ''));
        if ($paths === []) {
            return [];
        }

        if (! $user->masksPublicPhotos()) {
            return array_values(array_filter(array_map(
                fn (string $p) => User::publicMediaUrl($p),
                $paths
            )));
        }

        $out = [];
        foreach ($paths as $index => $path) {
            $masked = $this->maskedPublicRelative($user->id, $index, $path);
            $maskedReady = Storage::disk('public')->exists($masked)
                && Storage::disk('public')->size($masked) >= 512;

            // Lazily create derivative once; never expose the clear original URL.
            // List endpoints pass $lazyGenerate=false so Discover stays fast.
            if (! $maskedReady && $lazyGenerate) {
                try {
                    $this->ensurePrivateOriginal($user->id, $index, $path);
                    $this->ensureMaskedPublic(
                        $user->id,
                        $index,
                        $path,
                        $this->readMaskLayout($user, (int) $index)
                    );
                    $this->overwritePublicOriginalWithMasked($user->id, $index, $path);
                    $maskedReady = Storage::disk('public')->exists($masked)
                        && Storage::disk('public')->size($masked) >= 512;
                } catch (\Throwable $e) {
                    Log::warning('photo_privacy_lazy_failed', [
                        'user' => $user->id,
                        'index' => $index,
                        'error' => $e->getMessage(),
                    ]);
                }
            }
            if ($maskedReady) {
                // Include the derivative mtime so clients discard older cached
                // bytes when an existing masked file is regenerated in place.
                $url = User::publicMediaUrl($masked);
                $version = Storage::disk('public')->lastModified($masked);
                $cacheKey = '17-'.$version;
                $out[] = $url ? $url.(str_contains($url, '?') ? '&' : '?').'v='.$cacheKey : $this->privacyPlaceholderDataUri();
            } else {
                $out[] = $this->privacyPlaceholderDataUri();
            }
        }

        return $out;
    }

    /**
     * Absolute URLs for the account owner (always clear when available).
     * Uses temporary signed URLs so <img> tags work without a Bearer header.
     *
     * @return list<string>
     */
    public function ownerPhotoUrls(User $user): array
    {
        $paths = array_values(array_filter($user->photos ?? [], fn ($p) => is_string($p) && $p !== ''));
        $out = [];
        foreach ($paths as $index => $path) {
            if (! $user->masksPublicPhotos()) {
                $url = User::publicMediaUrl($path);
                if ($url) {
                    // Cache-bust so updated photos show immediately after save.
                    $out[] = $url.(str_contains($url, '?') ? '&' : '?').'v='.substr(md5($path), 0, 8);
                }
                continue;
            }

            // Signed link streams the private clear original (public /storage is masked).
            $out[] = URL::temporarySignedRoute(
                'media.owner-photo',
                now()->addHours(12),
                ['userId' => $user->id, 'index' => $index]
            );
        }

        return $out;
    }

    /**
     * Replace the cached private original for one slot from a clear public file.
     * Call this immediately after uploading a new/cropped photo — before protectUser
     * may overwrite the public path with a masked derivative.
     */
    public function replacePrivateOriginal(int $userId, int $index, string $clearSourcePath): void
    {
        $this->ensurePrivateOriginal($userId, $index, $clearSourcePath, true);
        $this->invalidateMaskedPublic($userId, $index, $clearSourcePath);
    }

    /** Drop all mask derivatives for the given photo paths (layout / remask). */
    public function invalidateAllMasked(int $userId, array $paths): void
    {
        foreach (array_values($paths) as $index => $path) {
            if (! is_string($path) || $path === '') {
                continue;
            }
            $this->invalidateMaskedPublic($userId, (int) $index, $path);
        }
    }

    /** Ensure private originals + public masked derivatives exist. */
    public function protectUser(User $user): void
    {
        $paths = array_values(array_filter($user->photos ?? [], fn ($p) => is_string($p) && $p !== ''));
        foreach ($paths as $index => $path) {
            try {
                $this->ensurePrivateOriginal($user->id, $index, $path);
                if ($user->masksPublicPhotos()) {
                    $this->ensureMaskedPublic(
                        $user->id,
                        $index,
                        $path,
                        $this->readMaskLayout($user, (int) $index)
                    );
                    $masked = $this->maskedPublicRelative($user->id, $index, $path);
                    if (Storage::disk('public')->exists($masked)
                        && Storage::disk('public')->size($masked) >= 512) {
                        // Keep old direct /storage links safe after a successful mask.
                        $this->overwritePublicOriginalWithMasked($user->id, $index, $path);
                    } else {
                        // Fail closed: if masking cannot be made, remove the public copy
                        // after its private original has been preserved.
                        $this->hideUnmaskedPublicOriginal($user->id, $index, $path);
                    }
                } else {
                    $this->restorePublicOriginal($user->id, $index, $path);
                }
            } catch (\Throwable $e) {
                if ($user->masksPublicPhotos()) {
                    try {
                        $this->hideUnmaskedPublicOriginal($user->id, $index, $path);
                    } catch (\Throwable) {
                        // Keep privacy enforcement best-effort without breaking profile saves.
                    }
                }
                Log::warning('photo_privacy_failed', [
                    'user' => $user->id,
                    'index' => $index,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }

    /** @return array{cx: float, cy: float, scale: float}|null */
    private function readMaskLayout(User $user, int $index = 0): ?array
    {
        $list = $user->settings['maskLayouts'] ?? null;
        if (is_array($list) && isset($list[$index]) && is_array($list[$index])) {
            $raw = $list[$index];
        } else {
            $raw = $user->settings['maskLayout'] ?? null;
        }
        if (! is_array($raw) || ! isset($raw['cx'], $raw['cy'])) {
            return null;
        }

        return [
            'cx' => max(0.08, min(0.92, (float) $raw['cx'])),
            'cy' => max(0.08, min(0.92, (float) $raw['cy'])),
            'scale' => max(0.65, min(1.7, (float) ($raw['scale'] ?? 1))),
        ];
    }

    public function privateAbsolutePath(int $userId, int $index): ?string
    {
        $key = $this->privateKey($userId, $index);
        $disk = Storage::disk('local');
        if (! $disk->exists($key)) {
            return null;
        }

        return $disk->path($key);
    }

    public function streamOwnerPhoto(User $owner, int $index)
    {
        $source = $owner->photos[$index] ?? null;
        // Signed media URLs previously saved into photos[] are useless as a source —
        // prefer any existing private original for this slot.
        if (is_string($source) && preg_match('#/media/photos/\d+/\d+#', $source)) {
            $source = null;
        }

        $this->ensurePrivateOriginal($owner->id, $index, $source);

        $absolute = $this->privateAbsolutePath($owner->id, $index);
        if ($absolute && is_file($absolute)) {
            return response()->file($absolute);
        }

        $public = Storage::disk('public');
        $legacy = $owner->photos[$index] ?? null;
        if (is_string($legacy) && ! str_starts_with($legacy, 'http') && $public->exists($legacy)) {
            return response()->file($public->path($legacy));
        }

        // Last resort so edit form is not a broken image: latest masked public derivative.
        foreach (['masked-v16', 'masked-v15', 'masked-v13', 'masked-v12', 'masked-v11'] as $ver) {
            foreach (['jpg', 'jpeg', 'png', 'webp'] as $ext) {
                $rel = 'photos/'.$owner->id.'/'.$ver.'/'.$index.'.'.$ext;
                if ($public->exists($rel)) {
                    return response()->file($public->path($rel));
                }
            }
        }

        abort(404);
    }

    private function privateKey(int $userId, int $index): string
    {
        return self::PRIVATE_DIR.'/'.$userId.'/original-'.$index.'.bin';
    }

    private function maskedPublicRelative(int $userId, int $index, string $source): string
    {
        $ext = 'jpg';
        if (preg_match('/\.(png|webp|gif|jpe?g)(\?|$)/i', $source, $m)) {
            $ext = strtolower($m[1]) === 'jpeg' ? 'jpg' : strtolower($m[1]);
            if ($ext === 'jpeg') {
                $ext = 'jpg';
            }
        }

        // v16 = SSD + 68 landmarks soft face oval (hair/ears/body stay clear).
        return 'photos/'.$userId.'/masked-v16/'.$index.'.'.$ext;
    }

    private function ensurePrivateOriginal(int $userId, int $index, mixed $source, bool $force = false): void
    {
        if (! is_string($source) || $source === '') {
            return;
        }

        $key = $this->privateKey($userId, $index);
        $local = Storage::disk('local');
        if (! $force && $local->exists($key) && $local->size($key) > 0) {
            return;
        }

        $binary = $this->readSourceBinary($source);
        if ($binary === null || $binary === '') {
            return;
        }

        $local->put($key, $binary);
    }

    /** Drop cached mask derivatives so a replaced photo gets a fresh face mask. */
    private function invalidateMaskedPublic(int $userId, int $index, string $source): void
    {
        $public = Storage::disk('public');
        $current = $this->maskedPublicRelative($userId, $index, $source);
        if ($public->exists($current)) {
            $public->delete($current);
        }
        // Older mask versions from prior pipeline revisions.
        foreach (['masked-v16', 'masked-v15', 'masked-v13', 'masked-v12', 'masked-v11', 'masked-v2'] as $ver) {
            foreach (['jpg', 'jpeg', 'png', 'webp'] as $ext) {
                $rel = 'photos/'.$userId.'/'.$ver.'/'.$index.'.'.$ext;
                if ($public->exists($rel)) {
                    $public->delete($rel);
                }
            }
        }
    }

    /** @param  array{cx: float, cy: float, scale: float}|null  $maskLayout */
    private function ensureMaskedPublic(int $userId, int $index, string $source, ?array $maskLayout = null): void
    {
        $maskedRel = $this->maskedPublicRelative($userId, $index, $source);
        $public = Storage::disk('public');
        if ($public->exists($maskedRel) && $public->size($maskedRel) > 512) {
            return;
        }

        $privateKey = $this->privateKey($userId, $index);
        $binary = Storage::disk('local')->exists($privateKey)
            ? Storage::disk('local')->get($privateKey)
            : $this->readSourceBinary($source);

        if ($binary === null || $binary === '') {
            return;
        }

        // Prefer user-adjusted oval when provided; otherwise auto-detect face.
        $blurred = $maskLayout
            ? ($this->blurFaceRegion($binary, $maskLayout) ?? $this->blurFaceRegionModern($binary))
            : ($this->blurFaceRegionModern($binary) ?? $this->blurFaceRegion($binary));
        if ($blurred === null) {
            // No masker available — never fall back to a clear file for public viewers.
            return;
        }

        $public->put($maskedRel, $blurred);
    }

    /**
     * Modern remask via Node TinyFaceDetector + soft elliptical frost.
     */
    private function blurFaceRegionModern(string $binary): ?string
    {
        $script = base_path('tools/modern_face_mask.mjs');
        if (! is_file($script)) {
            return null;
        }

        $node = $this->resolveNodeBinary();
        if ($node === null) {
            return null;
        }

        $in = tempnam(sys_get_temp_dir(), 'ixoya_face_in_');
        $out = tempnam(sys_get_temp_dir(), 'ixoya_face_out_');
        if ($in === false || $out === false) {
            return null;
        }

        $inJpg = $in.'.jpg';
        $outJpg = $out.'.jpg';
        @unlink($in);
        @unlink($out);

        try {
            if (file_put_contents($inJpg, $binary) === false) {
                return null;
            }

            $cmd = escapeshellarg($node).' '.escapeshellarg($script).' '
                .escapeshellarg($inJpg).' '.escapeshellarg($outJpg).' 2>&1';
            $lines = [];
            $code = 1;
            exec($cmd, $lines, $code);

            if ($code !== 0 || ! is_file($outJpg) || filesize($outJpg) < 512) {
                Log::warning('modern_face_mask_failed', [
                    'code' => $code,
                    'out' => implode("\n", array_slice($lines, -8)),
                ]);

                return null;
            }

            $result = file_get_contents($outJpg);

            return is_string($result) && $result !== '' ? $result : null;
        } catch (\Throwable $e) {
            Log::warning('modern_face_mask_exception', ['error' => $e->getMessage()]);

            return null;
        } finally {
            @unlink($inJpg);
            @unlink($outJpg);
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
            exec(escapeshellarg($bin).' -v 2>&1', $probe, $code);
            if ($code === 0) {
                $path = $bin;

                return $path;
            }
        }

        return null;
    }

    private function overwritePublicOriginalWithMasked(int $userId, int $index, string $source): void
    {
        if (str_starts_with($source, 'http://') || str_starts_with($source, 'https://')) {
            return;
        }
        $rel = ltrim($source, '/');
        $public = Storage::disk('public');
        if (! $public->exists($rel)) {
            return;
        }
        $maskedRel = $this->maskedPublicRelative($userId, $index, $source);
        if (! $public->exists($maskedRel)) {
            return;
        }
        $public->put($rel, $public->get($maskedRel));
    }

    /** Remove a clear public copy only after confirming its private original is safe. */
    private function hideUnmaskedPublicOriginal(int $userId, int $index, string $source): void
    {
        if (str_starts_with($source, 'http://') || str_starts_with($source, 'https://')) {
            return;
        }

        $rel = ltrim($source, '/');
        if (! str_starts_with($rel, 'photos/'.$userId.'/')) {
            return;
        }

        $private = Storage::disk('local');
        $privateKey = $this->privateKey($userId, $index);
        if (! $private->exists($privateKey) || $private->size($privateKey) < 512) {
            return;
        }

        $public = Storage::disk('public');
        if ($public->exists($rel)) {
            $public->delete($rel);
        }
    }

    private function restorePublicOriginal(int $userId, int $index, string $source): void
    {
        if (str_starts_with($source, 'http://') || str_starts_with($source, 'https://')) {
            return;
        }
        $rel = ltrim($source, '/');
        $privateKey = $this->privateKey($userId, $index);
        if (! Storage::disk('local')->exists($privateKey)) {
            return;
        }
        Storage::disk('public')->put($rel, Storage::disk('local')->get($privateKey));
    }

    private function readSourceBinary(string $source): ?string
    {
        if (str_starts_with($source, 'http://') || str_starts_with($source, 'https://')) {
            try {
                $res = Http::timeout(20)->withHeaders(['User-Agent' => 'IxoyaPrivacy/1.0'])->get($source);
                if ($res->successful()) {
                    return $res->body();
                }
            } catch (\Throwable) {
                return null;
            }

            return null;
        }

        $rel = ltrim($source, '/');
        if (Storage::disk('public')->exists($rel)) {
            return Storage::disk('public')->get($rel);
        }

        // Absolute public path form storage/…
        $path = parse_url($source, PHP_URL_PATH) ?: '';
        if (preg_match('#/storage/(.+)$#', $path, $m)) {
            $rel = urldecode($m[1]);
            if (Storage::disk('public')->exists($rel)) {
                return Storage::disk('public')->get($rel);
            }
        }

        return null;
    }

    /**
     * Face-only privacy: detect the face (skin cluster + portrait fallback),
     * then soft-blur a tight oval over eyes/nose/mouth. Hair, ears, neck,
     * and body stay sharp. No dark veil — light, frosted blur like dating apps.
     */
    /**
     * @param  array{cx?: float, cy?: float, scale?: float}|null  $maskLayout  Normalized 0–1 oval from the app.
     */
    private function blurFaceRegion(string $binary, ?array $maskLayout = null): ?string
    {
        if (! function_exists('imagecreatefromstring') || ! function_exists('imagefilter')) {
            return null;
        }

        $img = @imagecreatefromstring($binary);
        if (! $img) {
            return null;
        }

        $w = imagesx($img);
        $h = imagesy($img);
        if ($w < 8 || $h < 8) {
            imagedestroy($img);

            return null;
        }

        if (is_array($maskLayout) && isset($maskLayout['cx'], $maskLayout['cy'])) {
            $scale = max(0.65, min(1.7, (float) ($maskLayout['scale'] ?? 1)));
            $cx = $w * max(0.08, min(0.92, (float) $maskLayout['cx']));
            $cy = $h * max(0.08, min(0.92, (float) $maskLayout['cy']));
            $rx = max(8.0, $w * 0.14 * $scale);
            $ry = max(8.0, $h * 0.16 * $scale);
        } else {
            $box = $this->estimateFaceBox($img, $w, $h);
            $cx = $box['cx'];
            $cy = $box['cy'];
            $rx = max(8.0, (float) $box['rx']);
            $ry = max(8.0, (float) $box['ry']);
        }

        $pad = (int) max(6, floor(min($rx, $ry) * 0.12));
        $x0 = max(0, (int) floor($cx - $rx) - $pad);
        $x1 = min($w - 1, (int) ceil($cx + $rx) + $pad);
        $y0 = max(0, (int) floor($cy - $ry) - $pad);
        $y1 = min($h - 1, (int) ceil($cy + $ry) + $pad);
        $cw = max(1, $x1 - $x0 + 1);
        $ch = max(1, $y1 - $y0 + 1);

        // Blur ONLY the face crop — body/background stay pixel-sharp.
        $face = imagecrop($img, ['x' => $x0, 'y' => $y0, 'width' => $cw, 'height' => $ch]);
        if (! $face) {
            imagedestroy($img);

            return null;
        }
        // Feather the blurred crop into the original without adding a white tint.
        for ($i = 0; $i < 52; $i++) {
            imagefilter($face, IMG_FILTER_GAUSSIAN_BLUR);
        }
        imagefilter($face, IMG_FILTER_SMOOTH, 2);

        for ($y = $y0; $y <= $y1; $y++) {
            for ($x = $x0; $x <= $x1; $x++) {
                $nx = ($x - $cx) / max(1.0, $rx);
                $ny = ($y - $cy) / max(1.0, $ry);
                $d = sqrt($nx * $nx + $ny * $ny);
                if ($d >= 1.0) {
                    continue;
                }
                // Keep facial features fully obscured through most of the oval,
                // then feather only the outer rim into the surrounding photo.
                $t = $d <= 0.88
                    ? 0.99
                    : 0.99 * pow(max(0.0, (1.0 - $d) / 0.12), 2);
                if ($t <= 0.02) {
                    continue;
                }
                $src = imagecolorat($img, $x, $y);
                $dst = imagecolorat($face, $x - $x0, $y - $y0);
                $sr = ($src >> 16) & 0xFF;
                $sg = ($src >> 8) & 0xFF;
                $sb = $src & 0xFF;
                $dr = ($dst >> 16) & 0xFF;
                $dg = ($dst >> 8) & 0xFF;
                $db = $dst & 0xFF;
                $r = (int) max(0, min(255, round($sr * (1 - $t) + $dr * $t)));
                $g = (int) max(0, min(255, round($sg * (1 - $t) + $dg * $t)));
                $b = (int) max(0, min(255, round($sb * (1 - $t) + $db * $t)));
                imagesetpixel($img, $x, $y, imagecolorallocate($img, $r, $g, $b));
            }
        }

        imagedestroy($face);

        ob_start();
        imagejpeg($img, null, 88);
        $out = ob_get_clean();
        imagedestroy($img);

        return is_string($out) && $out !== '' ? $out : null;
    }

    /**
     * Locate a full-face oval (eyes → mouth). Uses a center-weighted density
     * grid so colored studio light / cool skin does not pull the mask off-face.
     *
     * @return array{cx:float,cy:float,rx:float,ry:float}
     */
    private function estimateFaceBox($img, int $w, int $h): array
    {
        $fallback = [
            'cx' => $w * 0.50,
            'cy' => $h * 0.38,
            'rx' => $w * 0.24,
            'ry' => $h * 0.22,
        ];

        $cols = 18;
        $rows = 14;
        $x0 = (int) floor($w * 0.08);
        $x1 = (int) floor($w * 0.92);
        $y0 = (int) floor($h * 0.04);
        $y1 = (int) floor($h * 0.62);
        $cellW = max(1, (int) floor(($x1 - $x0) / $cols));
        $cellH = max(1, (int) floor(($y1 - $y0) / $rows));
        $step = max(2, (int) floor(min($cellW, $cellH) / 3));

        $grid = array_fill(0, $rows, array_fill(0, $cols, 0.0));
        $best = 0.0;
        $bestC = (int) floor($cols / 2);
        $bestR = (int) floor($rows * 0.45);

        for ($r = 0; $r < $rows; $r++) {
            for ($c = 0; $c < $cols; $c++) {
                $cx0 = $x0 + $c * $cellW;
                $cy0 = $y0 + $r * $cellH;
                $hits = 0.0;
                $samples = 0.0;
                for ($y = $cy0; $y < $cy0 + $cellH; $y += $step) {
                    for ($x = $cx0; $x < $cx0 + $cellW; $x += $step) {
                        if ($x >= $w || $y >= $h) {
                            continue;
                        }
                        $samples += 1;
                        $rgb = imagecolorat($img, $x, $y);
                        $rr = ($rgb >> 16) & 0xFF;
                        $gg = ($rgb >> 8) & 0xFF;
                        $bb = $rgb & 0xFF;
                        if ($this->isSkinTone($rr, $gg, $bb)) {
                            $hits += 1.0;
                        } elseif ($this->isFaceMidtone($rr, $gg, $bb)) {
                            $hits += 0.45;
                        }
                    }
                }
                if ($samples < 1) {
                    continue;
                }
                $density = $hits / $samples;
                // Strong portrait prior: prefer center / upper-mid face zone.
                $nx = (($c + 0.5) / $cols) - 0.5;
                $ny = (($r + 0.5) / $rows) - 0.42;
                $centerW = exp(-(($nx * $nx) / 0.085 + ($ny * $ny) / 0.12));
                $score = $density * (0.35 + 0.65 * $centerW);
                $grid[$r][$c] = $score;
                if ($score > $best) {
                    $best = $score;
                    $bestC = $c;
                    $bestR = $r;
                }
            }
        }

        // Weak signal (cool light / low skin hits) → reliable centered portrait oval.
        if ($best < 0.08) {
            return $fallback;
        }

        // Grow a connected blob around the peak so the oval covers the whole face.
        $queue = [[$bestR, $bestC]];
        $seen = [];
        $seen[$bestR.':'.$bestC] = true;
        $minC = $bestC;
        $maxC = $bestC;
        $minR = $bestR;
        $maxR = $bestR;
        $sumC = 0.0;
        $sumR = 0.0;
        $sumW = 0.0;
        $thresh = max(0.05, $best * 0.42);

        while ($queue !== []) {
            [$cr, $cc] = array_shift($queue);
            $score = $grid[$cr][$cc];
            if ($score < $thresh) {
                continue;
            }
            $sumC += ($cc + 0.5) * $score;
            $sumR += ($cr + 0.5) * $score;
            $sumW += $score;
            $minC = min($minC, $cc);
            $maxC = max($maxC, $cc);
            $minR = min($minR, $cr);
            $maxR = max($maxR, $cr);
            foreach ([[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as [$dr, $dc]) {
                $nr = $cr + $dr;
                $nc = $cc + $dc;
                $key = $nr.':'.$nc;
                if ($nr < 0 || $nr >= $rows || $nc < 0 || $nc >= $cols || isset($seen[$key])) {
                    continue;
                }
                if ($grid[$nr][$nc] < $thresh) {
                    continue;
                }
                $seen[$key] = true;
                $queue[] = [$nr, $nc];
            }
        }

        if ($sumW < 0.01) {
            return $fallback;
        }

        $cx = $x0 + ($sumC / $sumW) * $cellW;
        $cy = $y0 + ($sumR / $sumW) * $cellH;
        $bw = max($cellW * 2, ($maxC - $minC + 1) * $cellW);
        $bh = max($cellH * 2, ($maxR - $minR + 1) * $cellH);

        // Full-face oval (not a cheek patch). Leave hair rim / ears mostly clear.
        $rx = min($w * 0.29, max($w * 0.19, $bw * 0.50));
        $ry = min($h * 0.26, max($h * 0.17, $bh * 0.52));
        if ($ry < $rx * 0.90) {
            $ry = min($h * 0.28, $rx * 1.02);
        }
        // Pull strongly toward portrait center if the blob drifted (blue gel light, etc.).
        $cx = $cx * 0.55 + ($w * 0.50) * 0.45;
        $cy = $cy * 0.70 + ($h * 0.38) * 0.30;
        $cx = min($w * 0.60, max($w * 0.40, $cx));
        $cy = min($h * 0.46, max($h * 0.24, $cy));

        // Close-up headshots: face fills the frame — keep oval on features, not hair/backdrop.
        if ($bw > $w * 0.42 || $bh > $h * 0.36) {
            $rx = max($rx, $w * 0.24);
            $ry = max($ry, $h * 0.22);
            $cx = $w * 0.50;
            $cy = $h * 0.39;
        }

        return [
            'cx' => $cx,
            'cy' => $cy,
            'rx' => $rx,
            'ry' => $ry,
        ];
    }

    private function isSkinTone(int $r, int $g, int $b): bool
    {
        // Skip saturated clothing reds / pure neons.
        if ($r > 140 && $g < 90 && $b < 90 && ($r - max($g, $b)) > 55) {
            return false;
        }

        $y = (int) (0.299 * $r + 0.587 * $g + 0.114 * $b);
        $cb = (int) (128 - 0.168736 * $r - 0.331264 * $g + 0.5 * $b);
        $cr = (int) (128 + 0.5 * $r - 0.418688 * $g - 0.081312 * $b);

        $rgbOk = $r > 60 && $g > 30 && $b > 15
            && $r >= $g - 8
            && ($r - $g) < 110
            && abs($r - $g) > 6;

        // Classic warm skin in YCbCr.
        $ycbcrOk = $y > 40 && $y < 245
            && $cb >= 77 && $cb <= 135
            && $cr >= 125 && $cr <= 180;

        // Cool / blue-gel studio light: skin still midtone, channels closer together.
        $coolOk = $y > 55 && $y < 230
            && max($r, $g, $b) - min($r, $g, $b) < 95
            && $b >= $r - 25
            && abs($r - $g) < 55
            && ! ($b > $r + 70 && $b > $g + 70); // skip pure blue backdrop

        return $rgbOk || $ycbcrOk || $coolOk;
    }

    /** Midtone flesh under odd lighting when strict skin rules miss. */
    private function isFaceMidtone(int $r, int $g, int $b): bool
    {
        $y = (int) (0.299 * $r + 0.587 * $g + 0.114 * $b);
        if ($y < 50 || $y > 220) {
            return false;
        }
        $span = max($r, $g, $b) - min($r, $g, $b);
        // Reject saturated backdrop / clothing.
        if ($span > 110) {
            return false;
        }
        // Reject near-black shirts / pure white walls.
        if ($y < 58 && $span < 25) {
            return false;
        }

        return $span >= 8;
    }

    private function privacyPlaceholderDataUri(): string
    {
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520">'
            .'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
            .'<stop offset="0%" stop-color="#1a1018"/><stop offset="100%" stop-color="#2a1824"/>'
            .'</linearGradient></defs>'
            .'<rect width="400" height="520" fill="url(#g)"/>'
            .'<circle cx="200" cy="190" r="58" fill="#3a2434"/>'
            .'<ellipse cx="200" cy="340" rx="110" ry="80" fill="#3a2434"/>'
            .'<text x="200" y="455" text-anchor="middle" fill="#c4aeb8" font-family="sans-serif" font-size="18">Private photo</text>'
            .'</svg>';

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }
}
