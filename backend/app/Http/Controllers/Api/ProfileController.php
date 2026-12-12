<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CallSession;
use App\Models\Like;
use App\Models\Report;
use App\Models\Message;
use App\Models\User;
use App\Services\IpGeolocationService;
use App\Services\PhotoPrivacyService;
use App\Support\DiscoveryRanking;
use App\Support\ReportedMessageEvidence;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class ProfileController extends Controller
{
    public function show(Request $request, int $id)
    {
        $profile = User::where('id', $id)
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->firstOrFail();

        // Owner viewing self gets clear photos; everyone else gets privacy-safe card.
        $viewer = $request->user();
        if ($viewer && (int) $viewer->id === (int) $profile->id) {
            return response()->json(['profile' => $profile->toProfileArray()]);
        }

        $card = $profile->toCardArray();
        if ($viewer) {
            $busy = Cache::remember('discover_busy_user_ids', 5, fn () => CallSession::busyUserIds());
            $card = DiscoveryRanking::profileDetails($profile, $viewer, $card, $busy);
            $card['likedByMe'] = Like::where('user_id', $viewer->id)->where('target_user_id', $profile->id)->exists();
            $card['matched'] = $card['likedByMe']
                && Like::where('user_id', $profile->id)->where('target_user_id', $viewer->id)->exists();
        }

        return response()->json(['profile' => $card]);
    }

    public function me(Request $request)
    {
        return response()->json(['profile' => $request->user()->toProfileArray()]);
    }

    public function updateCity(Request $request)
    {
        $member = $request->user();
        abort_unless($member->registration_complete, 403);

        $place = $request->validate([
            'city' => 'nullable|string|max:80',
            'state' => 'nullable|string|max:80',
            'country' => 'nullable|string|max:80',
            'source' => 'nullable|in:gps,ip,manual',
            'latitude' => 'nullable|numeric|between:-90,90',
            'longitude' => 'nullable|numeric|between:-180,180',
            'accuracy' => 'nullable|numeric|min:0|max:100000',
        ]);

        $source = $place['source'] ?? (
            isset($place['latitude'], $place['longitude']) ? 'gps' : 'manual'
        );

        // GPS always wins. IP fills only when GPS has never been stored.
        if ($source === 'ip' && $member->location_source === 'gps' && $member->latitude !== null) {
            return response()->json([
                'location' => $this->locationPayload($member),
                'skipped' => true,
                'reason' => 'gps_already_set',
            ]);
        }

        if ($source === 'ip' && blank($place['city'] ?? null)) {
            $resolved = app(IpGeolocationService::class)->resolve($request->ip());
            if (! $resolved) {
                return response()->json([
                    'message' => 'Could not resolve location from IP.',
                    'location' => $this->locationPayload($member),
                ], 422);
            }
            $place = array_merge($place, $resolved);
        }

        if (blank($place['city'] ?? null) || blank($place['country'] ?? null)) {
            return response()->json(['message' => 'City and country are required.'], 422);
        }

        $updates = [
            'city' => $place['city'],
            'district' => $place['city'],
            'state' => $place['state'] ?? null,
            'country' => $place['country'],
            'location_source' => $source,
            'location_updated_at' => now(),
        ];

        if ($source === 'gps') {
            $updates['latitude'] = $place['latitude'] ?? null;
            $updates['longitude'] = $place['longitude'] ?? null;
            $updates['location_accuracy'] = isset($place['accuracy'])
                ? (int) round((float) $place['accuracy'])
                : null;
        } elseif ($source === 'ip') {
            // Approximate IP place — clear precise coords until GPS is enabled later.
            $updates['latitude'] = null;
            $updates['longitude'] = null;
            $updates['location_accuracy'] = null;
        }

        $member->update($updates);

        return response()->json(['location' => $this->locationPayload($member->fresh())]);
    }

    /**
     * @return array<string, mixed>
     */
    private function locationPayload(User $member): array
    {
        return [
            'city' => $member->city ?: $member->district,
            'district' => $member->district ?: $member->city,
            'state' => $member->state,
            'country' => $member->country,
            'latitude' => $member->latitude !== null ? (float) $member->latitude : null,
            'longitude' => $member->longitude !== null ? (float) $member->longitude : null,
            'locationSource' => $member->location_source,
            'locationAccuracy' => $member->location_accuracy,
            'locationUpdatedAt' => optional($member->location_updated_at)?->toIso8601String(),
        ];
    }

    public function updateSettings(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'settings' => 'nullable|array',
            'maskOn' => 'nullable|boolean',
            'chat' => 'nullable|boolean',
            'voice' => 'nullable|boolean',
            'video' => 'nullable|boolean',
        ]);

        if (array_key_exists('settings', $data) && is_array($data['settings'])) {
            $user->settings = array_merge($user->settings ?? [], $data['settings']);
        }

        if (array_key_exists('maskOn', $data) && $data['maskOn'] !== null) {
            $user->mask_on = (bool) $data['maskOn'];
        }

        if ($user->gender === 'Woman' && (
            array_key_exists('chat', $data) || array_key_exists('voice', $data) || array_key_exists('video', $data)
        )) {
            $prefs = \App\Support\CommunicationPreferences::normalize($data, $user);
            $user->fill(\App\Support\CommunicationPreferences::columns($prefs));
        }

        $user->save();
        app(PhotoPrivacyService::class)->protectUser($user->fresh());

        return response()->json([
            'message' => 'Settings saved.',
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }

    public function block(Request $request, int $id)
    {
        if ((int) $request->user()->id === (int) $id) {
            return response()->json(['message' => 'You cannot block yourself.'], 422);
        }

        DB::table('blocks')->updateOrInsert(
            ['user_id' => $request->user()->id, 'blocked_user_id' => $id],
            ['created_at' => now(), 'updated_at' => now()]
        );

        return response()->json(['message' => 'Blocked.']);
    }

    public function blocks(Request $request)
    {
        $ids = DB::table('blocks')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->pluck('blocked_user_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if ($ids === []) {
            return response()->json(['blocks' => []]);
        }

        $users = User::query()
            ->whereIn('id', $ids)
            ->get()
            ->keyBy('id');

        $blocks = [];
        foreach ($ids as $id) {
            $u = $users->get($id);
            if (! $u) {
                continue;
            }
            $card = $u->toCardArray();
            $blocks[] = [
                'id' => (int) $u->id,
                'name' => $card['name'] ?? $u->display_name ?: $u->name,
                'photo' => is_array($card['photos'] ?? null) ? ($card['photos'][0] ?? null) : null,
                'city' => $card['city'] ?? $u->city,
                'gender' => $u->gender,
            ];
        }

        return response()->json(['blocks' => $blocks]);
    }

    public function unblock(Request $request, int $id)
    {
        DB::table('blocks')
            ->where('user_id', $request->user()->id)
            ->where('blocked_user_id', $id)
            ->delete();

        return response()->json(['message' => 'Unblocked.']);
    }

    public function report(Request $request, int $id)
    {
        if ((int) $request->user()->id === (int) $id) {
            return response()->json(['message' => 'You cannot report yourself.'], 422);
        }

        $validator = Validator::make($request->all(), [
            'reason' => 'nullable|string|max:80',
            'details' => 'nullable|string|max:1000',
            'messageId' => 'nullable|integer|min:1',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid report.', 'errors' => $validator->errors()], 422);
        }

        User::where('id', $id)->where('registration_complete', true)->firstOrFail();

        $reporterId = (int) $request->user()->id;
        $data = $validator->validated();
        $reason = ($data['reason'] ?? null) ?: 'other';
        $messageId = $data['messageId'] ?? null;
        $message = null;
        if ($messageId !== null) {
            $message = Message::query()->whereKey($messageId)->where('sender_id', $id)
                ->whereHas('conversation', function ($query) use ($reporterId, $id) {
                    $query->where(function ($pair) use ($reporterId, $id) {
                        $pair->where('user_one_id', min($reporterId, $id))
                            ->where('user_two_id', max($reporterId, $id))
                            ->orWhere(fn ($reverse) => $reverse->where('user_one_id', max($reporterId, $id))
                                ->where('user_two_id', min($reporterId, $id)));
                    });
                })->firstOrFail();
        }

        $report = DB::transaction(function () use ($reporterId, $id, $reason, $messageId, $data) {
            $report = Report::create([
                'reporter_id' => $reporterId,
                'reported_user_id' => $id,
                'reason' => $reason,
                'details' => $data['details'] ?? null,
                'message_id' => $messageId,
                'priority' => in_array($reason, Report::SAFETY_REASONS, true) ? 'urgent' : 'normal',
            ]);
            DB::table('passes')->updateOrInsert(
                ['user_id' => $reporterId, 'target_user_id' => $id],
                ['created_at' => now(), 'updated_at' => now()]
            );
            return $report;
        });

        if ($report->priority === 'urgent' && $message !== null) {
            try {
                ReportedMessageEvidence::preserve($message);
            } catch (\Throwable) {
                \Illuminate\Support\Facades\Log::warning('Child safety evidence could not be preserved at intake.', ['report_id' => $report->id]);
            }
        }

        return response()->json(['message' => 'Report submitted. Thank you.', 'reference' => $report->id], 201);
    }

    /** Warnings issued by admins (stored on user settings). */
    public function warnings(Request $request)
    {
        $settings = is_array($request->user()->settings) ? $request->user()->settings : [];
        $raw = $settings['warnings'] ?? [];
        $list = [];
        if (is_array($raw)) {
            foreach ($raw as $row) {
                if (! is_array($row)) {
                    continue;
                }
                $body = trim((string) ($row['body'] ?? $row['message'] ?? ''));
                if ($body === '') {
                    continue;
                }
                $list[] = [
                    'id' => (string) ($row['id'] ?? count($list) + 1),
                    'title' => (string) ($row['title'] ?? 'Warning'),
                    'body' => $body,
                    'createdAt' => $row['createdAt'] ?? $row['at'] ?? null,
                ];
            }
        }
        $note = trim((string) ($settings['adminNotes'] ?? ''));
        if ($note !== '' && $list === []) {
            $list[] = [
                'id' => 'admin-note',
                'title' => 'Admin note',
                'body' => $note,
                'createdAt' => null,
            ];
        }

        return response()->json(['warnings' => $list]);
    }

    /**
     * Permanently close the member account (Play Store / privacy deletion).
     * Anonymizes PII, clears photos, revokes tokens, and signs the user out.
     */
    public function deleteAccount(Request $request)
    {
        $user = $request->user();
        $id = (int) $user->id;

        DB::table('personal_access_tokens')
            ->where('tokenable_type', User::class)
            ->where('tokenable_id', $id)
            ->delete();

        $user->forceFill([
            'email' => 'deleted+'.$id.'@deleted.local',
            'name' => 'Deleted User',
            'display_name' => 'Deleted User',
            'phone' => null,
            'bio' => null,
            'photos' => [],
            'city' => null,
            'state' => null,
            'district' => null,
            'coins' => 0,
            'status' => 'deleted',
            'registration_complete' => false,
            'online' => false,
            'last_active' => 'Offline',
            'settings' => array_merge($user->settings ?? [], [
                'deletedAt' => now()->toIso8601String(),
                'deleteRequested' => true,
            ]),
        ])->save();

        return response()->json([
            'message' => 'Your account has been deleted.',
            'deleted' => true,
        ]);
    }
}
