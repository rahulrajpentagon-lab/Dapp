<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\BankVerificationService;
use App\Services\PhotoPrivacyService;
use App\Services\ReferralRewardService;
use App\Support\CoinBilling;
use App\Support\DiscoveryCatalog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class RegisterController extends Controller
{
    public function meta()
    {
        $indiaStates = [
            'Kerala' => ['Thiruvananthapuram', 'Kochi', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur'],
            'Karnataka' => ['Bengaluru Urban', 'Mysuru', 'Mangaluru', 'Hubballi', 'Belagavi', 'Udupi'],
            'Tamil Nadu' => ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli'],
            'Maharashtra' => ['Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Thane'],
            'Delhi' => ['New Delhi', 'Central Delhi', 'South Delhi', 'North Delhi'],
            'Telangana' => ['Hyderabad', 'Warangal', 'Nizamabad'],
            'Andhra Pradesh' => ['Visakhapatnam', 'Vijayawada', 'Guntur'],
            'Goa' => ['North Goa', 'South Goa'],
        ];

        $locations = [
            'India' => $indiaStates,
            'United States' => [
                'California' => ['Los Angeles', 'San Francisco', 'San Diego'],
                'New York' => ['New York City', 'Buffalo', 'Albany'],
                'Texas' => ['Austin', 'Houston', 'Dallas'],
            ],
            'United Kingdom' => [
                'England' => ['London', 'Manchester', 'Birmingham'],
                'Scotland' => ['Edinburgh', 'Glasgow'],
            ],
            'Canada' => [
                'Ontario' => ['Toronto', 'Ottawa'],
                'British Columbia' => ['Vancouver', 'Victoria'],
            ],
            'United Arab Emirates' => [
                'Dubai' => ['Dubai'],
                'Abu Dhabi' => ['Abu Dhabi'],
            ],
            'Singapore' => [
                'Singapore' => ['Singapore'],
            ],
            'Portugal' => [
                'Lisbon' => ['Lisbon'],
                'Porto' => ['Porto'],
            ],
            'Japan' => [
                'Tokyo' => ['Tokyo'],
                'Kyoto' => ['Kyoto', 'Osaka'],
            ],
            'Mexico' => [
                'Mexico City' => ['Mexico City'],
                'Jalisco' => ['Guadalajara'],
            ],
            'Spain' => [
                'Catalonia' => ['Barcelona'],
                'Madrid' => ['Madrid'],
            ],
            'France' => [
                'Île-de-France' => ['Paris'],
                'Auvergne-Rhône-Alpes' => ['Lyon'],
            ],
            'Germany' => [
                'Berlin' => ['Berlin'],
                'Bavaria' => ['Munich'],
            ],
        ];

        $interests = DiscoveryCatalog::current()['interests'];

        return response()->json([
            'languages' => ['Malayalam', 'Hindi', 'Kannada', 'Tamil', 'English'],
            'meetLanguages' => ['Malayalam', 'Hindi', 'Kannada', 'Tamil', 'English'],
            'interests' => array_column($interests, 'key'),
            'interestLabels' => (object) array_column($interests, 'label', 'key'),
            'education' => [
                'High school', "Bachelor's", "Master's", 'Doctorate', 'Trade / vocational', 'Prefer not to say',
            ],
            'occupation' => [
                'Student', 'Working professional', 'Business owner', 'Freelancer', 'Other',
            ],
            'maritalStatus' => ['Single', 'Married', 'Divorced', 'Widowed', 'Separated'],
            'regions' => $indiaStates,
            'locations' => $locations,
            'countries' => array_keys($locations),
            'phoneCodes' => [
                ['code' => '+91', 'label' => 'IN +91'],
                ['code' => '+1', 'label' => 'US/CA +1'],
                ['code' => '+44', 'label' => 'UK +44'],
                ['code' => '+971', 'label' => 'AE +971'],
                ['code' => '+65', 'label' => 'SG +65'],
                ['code' => '+81', 'label' => 'JP +81'],
                ['code' => '+33', 'label' => 'FR +33'],
                ['code' => '+49', 'label' => 'DE +49'],
            ],
            'talkPlans' => [
                ['key' => 'chat', 'label' => 'Lady Chat', 'price' => 199],
                ['key' => 'audio', 'label' => 'Audio call', 'price' => 399],
                ['key' => 'video-open', 'label' => 'Video call', 'price' => 899],
            ],
            'womanRates' => CoinBilling::womanRates(),
            'coinRates' => CoinBilling::rates(),
            'samplePhotos' => [
                'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=800&q=75',
                'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=800&q=75',
                'https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?auto=format&fit=crop&w=800&q=75',
            ],
        ]);
    }

    /**
     * Upload one profile photo as multipart (preferred) or base64.
     * Avoids stuffing huge data URLs into /register/complete JSON.
     */
    public function uploadPhoto(Request $request)
    {
        $user = $request->user();
        $validator = Validator::make($request->all(), [
            // Large originals are accepted — we always recompress server-side.
            'photo' => 'nullable|file|max:30720',
            'photoBase64' => 'nullable|string',
            'index' => 'nullable|integer|min:0|max:2',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'message' => 'Invalid photo upload.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $dir = 'photos/'.$user->id;
        $index = (int) $request->input('index', 0);
        $path = null;
        // JSON body field alias used by the mobile app.
        $base64 = $request->input('photoBase64') ?: $request->input('photo_base64');

        try {
            if ($request->hasFile('photo')) {
                $file = $request->file('photo');
                $binary = file_get_contents($file->getRealPath());
                if ($binary === false || $binary === '') {
                    return response()->json(['message' => 'Could not read uploaded photo.'], 422);
                }
                $mime = (string) ($file->getMimeType() ?: 'image/jpeg');
                $path = $this->persistResizedPhotoBinary($binary, $mime, $dir, 'photo-'.($index + 1).'-'.time());
            } elseif (is_string($base64) && $base64 !== '') {
                $path = $this->storeBase64Image($base64, $dir, 'photo-'.($index + 1).'-'.time());
            }
        } catch (\Throwable $e) {
            return response()->json([
                'message' => 'Could not process this photo. Please try another image.',
            ], 422);
        }

        if (! $path) {
            return response()->json(['message' => 'Could not process this photo. Please try another image.'], 422);
        }

        $privacy = app(PhotoPrivacyService::class);
        $privacy->replacePrivateOriginal((int) $user->id, $index, $path);

        return response()->json([
            'message' => 'Photo uploaded.',
            'path' => $path,
            'url' => User::publicMediaUrl($path),
        ]);
    }

    public function complete(Request $request)
    {
        $user = $request->user();
        $data = $request->all();

        // Quick onboarding (email → gender → language [→ bank/comms for women])
        // allows placeholders for profile fields that are collected later.
        $rules = [
            'phoneCode' => 'nullable|string|max:8',
            'phone' => 'nullable|string|max:15',
            'dob' => [
                $user->registration_complete ? 'nullable' : 'required',
                'date_format:Y-m-d',
                'before_or_equal:'.today('Asia/Kolkata')->subYearsNoOverflow(18)->format('Y-m-d'),
            ],
            'gender' => 'required|in:Woman,Man',
            'displayName' => 'nullable|string|min:2|max:24',
            'country' => 'nullable|string',
            'state' => 'nullable|string',
            'district' => 'nullable|string|min:2|max:80',
            'city' => 'nullable|string|min:2|max:80',
            'languages' => 'required|array|min:1',
            'education' => 'nullable|string',
            'occupation' => 'nullable|string',
            'bio' => 'nullable|string|max:400',
            'interests' => 'nullable|array',
            'ageMin' => 'nullable|integer|min:18|max:70',
            'ageMax' => 'nullable|integer|min:18|max:70',
            'distance' => 'nullable|integer|min:2|max:500',
            'photos' => 'nullable|array|max:3',
            'termsAccepted' => 'accepted',
            'selfieStatus' => 'nullable|string',
            'maritalStatus' => 'nullable|string|max:40',
            'referralCode' => 'nullable|string|max:32',
        ];

        // Bank details are optional at registration. Women can join earning now and
        // add / update bank later before requesting a withdrawal.
        if (($data['gender'] ?? null) === 'Woman') {
            $rules['legalName'] = 'nullable|string|min:3';
            $rules['bankName'] = 'nullable|string|min:3';
            $rules['accountNumber'] = 'nullable|string|min:9|max:18';
            $rules['ifsc'] = 'nullable|string';
            $rules['bankPhone'] = ['nullable', 'string', 'max:32', function ($attribute, $value, $fail) {
                if (is_string($value) && ! preg_match('/^\+?[0-9]{7,15}$/D', preg_replace('/[\s()-]+/', '', $value))) {
                    $fail('Enter a bank phone number with 7 to 15 digits, or leave it blank.');
                }
            }];
        }

        $validator = Validator::make($data, $rules, [
            'dob.required' => 'Enter your date of birth. Ixoya is for adults aged 18 or older.',
            'dob.before_or_equal' => 'You must be 18 or older to use Ixoya.',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Please fix the highlighted fields.',
                'errors' => $validator->errors(),
            ], 422);
        }

        // Masked video option removed — women who enable video are open-face only.
        $videoStyle = null;
        if (($data['gender'] ?? null) === 'Woman' && ! empty($data['video'])) {
            $videoStyle = 'open';
        }
        $rates = null;
        if (($data['gender'] ?? null) === 'Woman') {
            $woman = CoinBilling::womanRates();
            $rates = [
                'currency' => 'INR',
                'unit' => 'minute',
                'chat' => (float) $woman['chat'],
                'voice' => (float) $woman['voice'],
                'video' => (float) $woman['videoOpen'],
            ];
        }

        $incomingPhotos = is_array($data['photos'] ?? null) ? $data['photos'] : [];
        $usePlaceholder = ! empty($data['usePlaceholderPhotos'])
            || (! empty($data['photosChoice']) && $data['photosChoice'] === 'skip');
        $stored = $usePlaceholder
            ? ['paths' => [], 'replaced' => []]
            : $this->storeProfilePhotos($user, $incomingPhotos);
        $photoPaths = $stored['paths'];
        $replacedIndexes = $stored['replaced'];
        // Keep existing paths when none uploaded.
        if (! $usePlaceholder && count($photoPaths) < 1) {
            $photoPaths = array_values(array_filter(
                $user->photos ?? [],
                fn ($p) => is_string($p) && trim($p) !== ''
            ));
        }
        // Skip upload → copy gender placeholder into this member's photo folder.
        if ($usePlaceholder || count($photoPaths) < 1) {
            $placeholder = $this->assignPlaceholderPhoto(
                $user,
                (string) ($data['gender'] ?? $user->gender ?? '')
            );
            if ($placeholder) {
                $photoPaths = [$placeholder];
                $replacedIndexes = [0];
            }
        }

        $wasComplete = (bool) $user->registration_complete;

        // Gender is permanent once the profile has been saved.
        $incomingGender = (string) ($data['gender'] ?? '');
        $lockedGender = in_array((string) $user->gender, ['Woman', 'Man'], true)
            ? (string) $user->gender
            : null;
        if ($wasComplete && $lockedGender) {
            if ($incomingGender !== '' && $incomingGender !== $lockedGender) {
                return response()->json([
                    'message' => 'Gender can’t be changed after it is saved.',
                ], 422);
            }
            $data['gender'] = $lockedGender;
        } elseif (! in_array($incomingGender, ['Woman', 'Man'], true)) {
            return response()->json(['message' => 'Choose Male or Female.'], 422);
        }

        $displayName = trim((string) ($data['displayName'] ?? ''));
        if ($displayName === '') {
            $emailLocal = strstr((string) $user->email, '@', true) ?: 'Member';
            $displayName = Str::limit(preg_replace('/[._+]+/', ' ', $emailLocal) ?: 'Member', 24, '');
        }
        $phoneDigits = preg_replace('/\D/', '', (string) ($data['phone'] ?? '')) ?: ($user->phone ?: '0000000000');
        $dob = $data['dob'] ?? $user->dob ?? now()->subYears(25)->format('Y-m-d');

        $payload = [
            'name' => $displayName,
            'display_name' => $displayName,
            'phone_code' => $data['phoneCode'] ?? $user->phone_code ?? '+91',
            'phone' => $phoneDigits,
            'dob' => $dob,
            'gender' => $data['gender'],
            'earning_joined' => ($data['gender'] === 'Woman') && ! empty($data['earningJoined']),
            'legal_name' => $data['legalName'] ?? $user->legal_name,
            'bank_name' => $data['bankName'] ?? $user->bank_name,
            'account_number' => isset($data['accountNumber'])
                ? preg_replace('/\s+/', '', (string) $data['accountNumber'])
                : $user->account_number,
            'ifsc' => isset($data['ifsc'])
                ? strtoupper(preg_replace('/\s+/', '', (string) $data['ifsc']))
                : $user->ifsc,
            ...($data['gender'] === 'Woman' && array_key_exists('bankPhone', $data) ? [
                'bank_phone' => isset($data['bankPhone']) && trim($data['bankPhone']) !== ''
                    ? preg_replace('/[\s()-]+/', '', $data['bankPhone'])
                    : null,
            ] : []),
            'country' => $data['country'] ?? $user->country ?? 'India',
            'state' => $data['state'] ?? $user->state,
            'district' => $data['district'] ?? $user->district,
            'city' => $data['city'] ?? ($data['district'] ?? $user->city),
            'languages' => $data['languages'],
            'education' => $data['education'] ?? $user->education ?? 'Prefer not to say',
            'occupation' => $data['occupation'] ?? $user->occupation ?? 'Other',
            'marital_status' => $data['maritalStatus'] ?? null,
            'bio' => ($data['bio'] ?? null) ?: ($user->bio ?: 'Hi! I just joined Ixoya.'),
            'interests' => array_values(array_filter($data['interests'] ?? $user->visibleInterests(), fn ($interest) => is_string($interest) && ! DiscoveryCatalog::isRetired($interest))) ?: ['Music'],
            'age_min' => $data['ageMin'] ?? $user->age_min ?? 24,
            'age_max' => $data['ageMax'] ?? $user->age_max ?? 36,
            'distance' => $data['distance'] ?? $user->distance ?? 50,
            'pref_languages' => $data['prefLanguages'] ?? [],
            'pref_education' => $data['prefEducation'] ?? 'Any',
            'pref_marital' => $data['prefMarital'] ?? 'Any',
            'connection_type' => $data['connectionType'] ?? null,
            'chat_enabled' => array_key_exists('chat', $data) ? ! empty($data['chat']) : true,
            'voice_enabled' => ! empty($data['voice']),
            'video_enabled' => ! empty($data['video']),
            'video_style' => $videoStyle,
            'photos' => $photoPaths,
            'mask_on' => $usePlaceholder
                ? false
                : (array_key_exists('maskOn', $data) ? (bool) $data['maskOn'] : (bool) $user->mask_on),
            'terms_accepted' => true,
            'talk_plan' => $data['talkPlan'] ?? null,
            'rates' => $rates,
            'registration_complete' => true,
            'distance_km' => $wasComplete ? $user->distance_km : rand(2, 40),
            'compatibility' => $wasComplete ? $user->compatibility : rand(78, 96),
            'why' => $wasComplete ? $user->why : 'Shared interests and compatible preferences.',
        ];
        if ($data['gender'] === 'Man') {
            $payload['selfie_status'] = 'Not required';
            $payload['verified'] = true;
        } elseif (! $wasComplete && ! $user->verified && $user->selfie_status !== 'Pending review') {
            $payload['selfie_status'] = 'Not required';
        }

        $settings = is_array($user->settings) ? $user->settings : [];
        $maskLayouts = $this->normalizeMaskLayouts($data['maskLayouts'] ?? $data['maskLayout'] ?? null);
        if (! empty($payload['mask_on']) && $maskLayouts !== []) {
            $settings['maskLayouts'] = $maskLayouts;
            $settings['maskLayout'] = $maskLayouts[0];
        } elseif (empty($payload['mask_on'])) {
            unset($settings['maskLayout'], $settings['maskLayouts']);
        }
        $payload['settings'] = $settings;

        if (($data['gender'] ?? null) === 'Woman' && (
            array_key_exists('legalName', $data)
            || array_key_exists('bankName', $data)
            || array_key_exists('accountNumber', $data)
            || array_key_exists('ifsc', $data)
            || array_key_exists('bankPhone', $data)
        )) {
            $bankIncoming = [
                'legal_name' => $payload['legal_name'] ?? null,
                'bank_name' => $payload['bank_name'] ?? null,
                'account_number' => $payload['account_number'] ?? null,
                'ifsc' => $payload['ifsc'] ?? null,
                'bank_phone' => $payload['bank_phone'] ?? null,
            ];
            $bankSubmitted = filled($bankIncoming['legal_name'])
                && filled($bankIncoming['bank_name'])
                && filled($bankIncoming['account_number'])
                && filled($bankIncoming['ifsc']);
            BankVerificationService::syncOnBankChange($user, $bankIncoming, submitted: $bankSubmitted);
        }

        $user->fill($payload);
        $user->save();
        $user->touchPresence();

        if (! $wasComplete) {
            ReferralRewardService::attachOnRegister($user->fresh(), $data['referralCode'] ?? null);
        }

        $privacy = app(PhotoPrivacyService::class);
        // While public files are still clear, refresh private cache for newly cropped uploads.
        foreach ($replacedIndexes as $idx) {
            if (isset($photoPaths[$idx])) {
                $privacy->replacePrivateOriginal((int) $user->id, (int) $idx, $photoPaths[$idx]);
            }
        }
        // Mask layout / mask_on changes must rebuild public derivatives.
        if (! empty($payload['mask_on']) || $replacedIndexes !== []) {
            $privacy->invalidateAllMasked((int) $user->id, $photoPaths);
        }
        $privacy->protectUser($user->fresh());

        return response()->json([
            'message' => $wasComplete ? 'Profile updated.' : 'Profile complete.',
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }

    /** Copy a gender avatar into the member's photo folder (skip-upload path). */
    private function assignPlaceholderPhoto(User $user, string $gender): ?string
    {
        $normalized = strtolower(trim($gender));
        $source = match (true) {
            in_array($normalized, ['man', 'male', 'm'], true) => 'placeholders/man.png',
            in_array($normalized, ['woman', 'female', 'f'], true) => 'placeholders/woman.png',
            default => 'placeholders/default.jpg',
        };
        if (! Storage::disk('public')->exists($source)) {
            $source = 'placeholders/default.jpg';
        }
        if (! Storage::disk('public')->exists($source)) {
            return null;
        }

        $dir = 'photos/'.(int) $user->id;
        $dest = $dir.'/placeholder-'.time().'.jpg';
        Storage::disk('public')->makeDirectory($dir);
        // Replace any previous profile photos with a fresh gender dummy.
        Storage::disk('public')->copy($source, $dest);

        return $dest;
    }

    /**
     * Persist up to 3 profile photos under storage/app/public/photos/{userId}.
     * Accepts http(s) URLs, existing storage paths, or data:image…;base64,… payloads.
     * On edit, owner signed media URLs / masked public URLs map back to existing originals
     * so photos are never wiped by a profile update.
     *
     * @param  array<int, mixed>  $photos
     * @return array{paths: list<string>, replaced: list<int>}
     */
    private function storeProfilePhotos(User $user, array $photos): array
    {
        $userId = (int) $user->id;
        $dir = 'photos/'.$userId;
        $existing = array_values(array_filter(
            $user->photos ?? [],
            fn ($p) => is_string($p) && trim($p) !== ''
        ));
        $saved = [];
        $replaced = [];

        foreach (array_values($photos) as $index => $item) {
            if ($index >= 3) {
                break;
            }
            if (! is_string($item) || trim($item) === '') {
                continue;
            }

            $item = trim($item);

            // Device file URIs are not uploadable — ignore rather than store a broken path.
            if (str_starts_with($item, 'file:') || str_starts_with($item, 'content:') || str_starts_with($item, 'ph://')) {
                if (isset($existing[$index])) {
                    $saved[] = $existing[$index];
                }

                continue;
            }

            // New upload (cropped/adjusted data URL).
            if (str_starts_with($item, 'data:') || str_contains($item, 'base64,')) {
                $path = $this->storeBase64Image($item, $dir, 'photo-'.($index + 1).'-'.time());
                if ($path) {
                    $replaced[] = count($saved);
                    $saved[] = $path;
                } elseif (isset($existing[$index])) {
                    // Keep previous photo if the new encode failed.
                    $saved[] = $existing[$index];
                }

                continue;
            }

            // Owner clear-photo signed route from edit form — keep stored original.
            $urlPath = parse_url($item, PHP_URL_PATH) ?: '';
            if (preg_match('#/media/photos/(\d+)/(\d+)#', $urlPath, $m)) {
                $uid = (int) $m[1];
                $idx = (int) $m[2];
                if ($uid === $userId && isset($existing[$idx])) {
                    $saved[] = $existing[$idx];

                    continue;
                }
            }

            // Masked public derivative — never store the mask path as the original.
            if (preg_match('#photos/'.$userId.'/masked[^/]*/(\d+)\.#', $item, $m)
                || preg_match('#/storage/photos/'.$userId.'/masked[^/]*/(\d+)\.#', $urlPath, $m)) {
                $idx = (int) $m[1];
                if (isset($existing[$idx])) {
                    $saved[] = $existing[$idx];

                    continue;
                }
                if (isset($existing[$index])) {
                    $saved[] = $existing[$index];

                    continue;
                }
            }

            if (str_starts_with($item, 'http://') || str_starts_with($item, 'https://')) {
                if (preg_match('#/storage/(.+)$#', $urlPath, $m)) {
                    $rel = urldecode($m[1]);
                    // Prefer matching an already-stored original for this user.
                    foreach ($existing as $epath) {
                        if ($epath === $rel || str_contains($rel, (string) $epath) || str_contains((string) $epath, $rel)) {
                            $saved[] = $epath;

                            continue 2;
                        }
                    }
                    // Do not persist masked-* keys as the source of truth.
                    if (preg_match('#^photos/'.$userId.'/masked#', $rel)) {
                        if (isset($existing[$index])) {
                            $saved[] = $existing[$index];

                            continue;
                        }
                    } else {
                        $saved[] = $rel;

                        continue;
                    }
                }

                // External URL already on the profile (e.g. seed Unsplash) — keep it.
                foreach ($existing as $epath) {
                    if ($epath === $item) {
                        $saved[] = $epath;

                        continue 2;
                    }
                }
                $saved[] = $item;

                continue;
            }

            // Relative storage path (including paths from /register/photos upload).
            $rel = ltrim($item, '/');
            if (preg_match('#^photos/'.$userId.'/masked#', $rel)) {
                if (isset($existing[$index])) {
                    $saved[] = $existing[$index];

                    continue;
                }
            }
            foreach ($existing as $epath) {
                if ($epath === $rel) {
                    $saved[] = $epath;

                    continue 2;
                }
            }
            // Fresh upload path for this user — treat as a replacement so private cache refreshes.
            if (str_starts_with($rel, 'photos/'.$userId.'/') && Storage::disk('public')->exists($rel)) {
                $replaced[] = count($saved);
                $saved[] = $rel;

                continue;
            }
            if (Storage::disk('public')->exists($rel)) {
                $saved[] = $rel;

                continue;
            }
            // Unknown relative path — keep previous slot if possible instead of blanking.
            if (isset($existing[$index])) {
                $saved[] = $existing[$index];
            }
        }

        // If the client sent fewer photos than before but all were "keep" failures,
        // fall back to previous originals so an edit never blanks the gallery.
        if ($saved === [] && $existing !== []) {
            return [
                'paths' => array_slice($existing, 0, 3),
                'replaced' => [],
            ];
        }

        return [
            'paths' => $saved,
            'replaced' => $replaced,
        ];
    }

    private function storeBase64Image(string $payload, string $dir, string $prefix): ?string
    {
        $payload = trim($payload);
        if ($payload === '') {
            return null;
        }

        $ext = 'jpg';
        $data = $payload;
        $mime = 'image/jpeg';

        if (preg_match('#^data:([^;]+);base64,(.+)$#s', $payload, $m)) {
            $mime = strtolower($m[1]);
            $data = $m[2];
            if (str_contains($mime, 'png')) {
                $ext = 'png';
            } elseif (str_contains($mime, 'webp')) {
                $ext = 'webp';
            } elseif (str_contains($mime, 'gif')) {
                $ext = 'gif';
            } else {
                $ext = 'jpg';
            }
        } elseif (str_contains($payload, 'base64,')) {
            $data = substr($payload, strpos($payload, 'base64,') + 7);
        }

        $binary = base64_decode($data, true);
        if ($binary === false || $binary === '') {
            return null;
        }

        return $this->persistResizedPhotoBinary($binary, $mime, $dir, $prefix);
    }

    /**
     * Always store a recompressed JPEG under ~1.2MB. Large phone photos are resized, not rejected.
     */
    private function persistResizedPhotoBinary(string $binary, string $mime, string $dir, string $prefix): ?string
    {
        $resized = $this->downscaleImageBinary($binary, $mime, 1280, 82)
            ?? $this->downscaleImageBinary($binary, $mime, 960, 72)
            ?? $this->downscaleImageBinary($binary, $mime, 720, 65)
            ?? $this->downscaleImageBinary($binary, $mime, 540, 58);

        if ($resized === null) {
            // Last resort: store original if it is already small enough.
            if (strlen($binary) <= 2 * 1024 * 1024) {
                $ext = str_contains(strtolower($mime), 'png') ? 'png' : 'jpg';
                $path = $dir.'/'.$prefix.'-'.Str::random(10).'.'.$ext;
                Storage::disk('public')->put($path, $binary);

                return $path;
            }

            return null;
        }

        // Keep shrinking until under soft size budget.
        $attempt = $resized;
        foreach ([960, 720, 540, 420] as $edge) {
            if (strlen($attempt) <= 1200 * 1024) {
                break;
            }
            $next = $this->downscaleImageBinary($attempt, 'image/jpeg', $edge, 62);
            if ($next !== null) {
                $attempt = $next;
            }
        }

        $path = $dir.'/'.$prefix.'-'.Str::random(10).'.jpg';
        Storage::disk('public')->put($path, $attempt);

        return $path;
    }

    /** Re-encode / downscale with GD when available. Returns JPEG bytes or null. */
    private function downscaleImageBinary(string $binary, string $mime, int $maxEdge = 1280, int $quality = 82): ?string
    {
        if (! function_exists('imagecreatefromstring')) {
            return null;
        }

        $img = @imagecreatefromstring($binary);
        if ($img === false) {
            return null;
        }

        $width = imagesx($img);
        $height = imagesy($img);
        if ($width < 1 || $height < 1) {
            imagedestroy($img);

            return null;
        }

        $scale = min(1, $maxEdge / max($width, $height));
        $newW = max(1, (int) round($width * $scale));
        $newH = max(1, (int) round($height * $scale));

        if ($scale < 1) {
            $canvas = imagecreatetruecolor($newW, $newH);
            imagecopyresampled($canvas, $img, 0, 0, 0, 0, $newW, $newH, $width, $height);
            imagedestroy($img);
            $img = $canvas;
        }

        ob_start();
        imagejpeg($img, null, max(40, min(92, $quality)));
        $out = ob_get_clean();
        imagedestroy($img);

        return is_string($out) && $out !== '' ? $out : null;
    }

    /**
     * @return array{cx: float, cy: float, scale: float}|null
     */
    private function normalizeMaskLayout(mixed $raw): ?array
    {
        if (! is_array($raw) || ! isset($raw['cx'], $raw['cy'])) {
            return null;
        }

        return [
            'cx' => max(0.08, min(0.92, (float) $raw['cx'])),
            'cy' => max(0.08, min(0.92, (float) $raw['cy'])),
            'scale' => max(0.65, min(1.7, (float) ($raw['scale'] ?? 1))),
        ];
    }

    /**
     * @param  mixed  $raw  Single layout or list of layouts
     * @return list<array{cx: float, cy: float, scale: float}>
     */
    private function normalizeMaskLayouts(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }
        // Single layout object.
        if (isset($raw['cx'], $raw['cy'])) {
            $one = $this->normalizeMaskLayout($raw);

            return $one ? [$one] : [];
        }
        $out = [];
        foreach (array_values($raw) as $item) {
            $one = $this->normalizeMaskLayout($item);
            if ($one) {
                $out[] = $one;
            }
            if (count($out) >= 3) {
                break;
            }
        }

        return $out;
    }
}
