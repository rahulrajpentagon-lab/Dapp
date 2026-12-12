<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Models\User;
use App\Models\Verification;
use App\Services\GenderVerificationService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

class AdminGenderVerificationController extends Controller
{
    public function dashboard()
    {
        return response()->json([
            'stats' => GenderVerificationService::dashboardStats(),
            'settings' => [
                'adminInitiatedEnabled' => GenderVerificationService::adminInitiatedEnabled(),
                'payoutVideoVerificationEnabled' => AppSetting::payoutVideoVerificationEnabled(),
            ],
        ]);
    }

    public function updateSettings(Request $request)
    {
        $data = $request->validate([
            'adminInitiatedEnabled' => 'nullable|boolean',
        ]);
        if (array_key_exists('adminInitiatedEnabled', $data)) {
            AppSetting::putMany([
                'gender_verification_admin_enabled' => $data['adminInitiatedEnabled'] ? '1' : '0',
            ]);
        }

        return response()->json([
            'settings' => [
                'adminInitiatedEnabled' => GenderVerificationService::adminInitiatedEnabled(),
                'payoutVideoVerificationEnabled' => AppSetting::payoutVideoVerificationEnabled(),
            ],
            'message' => 'Gender verification settings saved.',
        ]);
    }

    public function campaigns(Request $request)
    {
        abort_unless(Schema::hasTable('gender_verification_campaigns'), 503, 'Campaigns are not ready.');
        $page = max(1, (int) $request->input('page', 1));
        $rows = DB::table('gender_verification_campaigns')->orderByDesc('id')->forPage($page, 20)->get();
        $counts = DB::table('gender_verification_requests')
            ->selectRaw('campaign_id, status, COUNT(*) as total')
            ->groupBy('campaign_id', 'status')
            ->get()
            ->groupBy('campaign_id');

        $items = $rows->map(function ($row) use ($counts) {
            $byStatus = $counts->get($row->id, collect())->keyBy('status');

            return [
                'id' => $row->id,
                'title' => $row->title,
                'description' => $row->description,
                'enabled' => (bool) $row->enabled,
                'mandatory' => (bool) $row->mandatory,
                'audience' => $row->audience,
                'targetMode' => $row->target_mode,
                'onlineOnly' => (bool) $row->online_only,
                'activeOnly' => (bool) $row->active_only,
                'frequency' => $row->frequency,
                'status' => $row->status,
                'startsAt' => $row->starts_at,
                'endsAt' => $row->ends_at,
                'createdBy' => $row->created_by,
                'counts' => [
                    'pending' => (int) ($byStatus->get('pending')?->total ?? 0),
                    'submitted' => (int) ($byStatus->get('submitted')?->total ?? 0),
                    'approved' => (int) ($byStatus->get('approved')?->total ?? 0),
                    'rejected' => (int) ($byStatus->get('rejected')?->total ?? 0),
                ],
            ];
        })->values();

        return response()->json(['items' => $items, 'page' => $page]);
    }

    public function storeCampaign(Request $request)
    {
        $data = $request->validate([
            'title' => 'required|string|max:160',
            'description' => 'nullable|string|max:1000',
            'enabled' => 'nullable|boolean',
            'mandatory' => 'nullable|boolean',
            'audience' => 'nullable|in:male,female,both',
            'targetMode' => 'nullable|in:unverified,verified,all',
            'onlineOnly' => 'nullable|boolean',
            'activeOnly' => 'nullable|boolean',
            'allUnverified' => 'nullable|boolean',
            'memberIds' => 'nullable|array|max:5000',
            'memberIds.*' => 'integer|min:1',
            'frequency' => 'nullable|in:once,until_action,every_open',
            'startsAt' => 'nullable|date',
            'endsAt' => 'nullable|date|after:startsAt',
        ]);

        $result = GenderVerificationService::createCampaign(
            $data,
            $data['memberIds'] ?? [],
            (string) ($request->attributes->get('admin_email') ?: 'admin')
        );

        return response()->json([
            'message' => 'Verification campaign created.',
            'created' => $result['created'],
            'skipped' => $result['skipped'],
            'campaignId' => $result['campaignId'],
            'stats' => GenderVerificationService::dashboardStats(),
        ], 201);
    }

    public function updateCampaign(Request $request, int $id)
    {
        abort_unless(Schema::hasTable('gender_verification_campaigns'), 503);
        $data = $request->validate([
            'enabled' => 'nullable|boolean',
            'status' => 'nullable|in:active,cancelled,draft,completed',
            'title' => 'nullable|string|max:160',
            'description' => 'nullable|string|max:1000',
            'endsAt' => 'nullable|date',
        ]);
        $row = DB::table('gender_verification_campaigns')->where('id', $id)->first();
        abort_unless($row, 404);

        $updates = ['updated_at' => now()];
        foreach (['title', 'description', 'status'] as $field) {
            if (array_key_exists($field, $data)) {
                $updates[$field] = $data[$field];
            }
        }
        if (array_key_exists('enabled', $data)) {
            $updates['enabled'] = $data['enabled'];
            if (! $data['enabled']) {
                $updates['status'] = 'cancelled';
            }
        }
        if (array_key_exists('endsAt', $data)) {
            $updates['ends_at'] = $data['endsAt'];
        }
        DB::table('gender_verification_campaigns')->where('id', $id)->update($updates);

        if (($updates['status'] ?? null) === 'cancelled') {
            DB::table('gender_verification_requests')
                ->where('campaign_id', $id)
                ->where('status', 'pending')
                ->update(['status' => 'cancelled', 'resolved_at' => now(), 'updated_at' => now()]);
        }

        return response()->json(['message' => 'Campaign updated.']);
    }

    public function submissions(Request $request)
    {
        $data = $request->validate([
            'status' => 'nullable|in:all,pending,approved,rejected',
            'source' => 'nullable|string|max:40',
            'q' => 'nullable|string|max:120',
            'page' => 'nullable|integer|min:1',
            'perPage' => 'nullable|integer|min:1|max:100',
        ]);
        $page = (int) ($data['page'] ?? 1);
        $perPage = (int) ($data['perPage'] ?? 25);
        $query = Verification::query()->with('user:id,name,display_name,email,gender,verified,selfie_status')
            ->whereNotNull('video_path')
            ->orderByDesc('id');

        $status = $data['status'] ?? 'pending';
        if ($status !== 'all') {
            $query->where('status', $status);
        }
        if (! empty($data['source'])) {
            $query->where('source', $data['source']);
        }
        if (! empty($data['q'])) {
            $q = $data['q'];
            $query->where(function ($builder) use ($q) {
                $builder->where('user_id', is_numeric($q) ? (int) $q : -1)
                    ->orWhereHas('user', function ($userQuery) use ($q) {
                        $userQuery->where('email', 'like', '%'.$q.'%')
                            ->orWhere('name', 'like', '%'.$q.'%')
                            ->orWhere('display_name', 'like', '%'.$q.'%');
                    });
            });
        }

        $total = (clone $query)->count();
        $items = $query->forPage($page, $perPage)->get()->map(fn (Verification $row) => $this->submissionPayload($row));

        return response()->json([
            'items' => $items,
            'meta' => [
                'page' => $page,
                'perPage' => $perPage,
                'total' => $total,
                'lastPage' => max(1, (int) ceil($total / $perPage)),
            ],
            'stats' => GenderVerificationService::dashboardStats(),
        ]);
    }

    public function review(Request $request, int $id)
    {
        $data = $request->validate([
            'decision' => 'required|in:approved,rejected',
            'reason' => 'nullable|required_if:decision,rejected|string|max:500',
        ]);
        $actor = (string) ($request->attributes->get('admin_email') ?: 'admin');

        $verification = DB::transaction(function () use ($id, $data, $actor) {
            $verification = Verification::query()->lockForUpdate()->findOrFail($id);
            abort_unless($verification->status === 'pending', 409, 'This verification is no longer pending.');
            $user = User::query()->lockForUpdate()->findOrFail($verification->user_id);
            if ($data['decision'] === 'approved') {
                GenderVerificationService::markApproved($user, $verification, $actor);
            } else {
                GenderVerificationService::markRejected($user, $verification, $data['reason'] ?? null, $actor);
            }
            DB::table('admin_member_reviews')->insert([
                'user_id' => $user->id,
                'verification_id' => $verification->id,
                'decision' => $data['decision'],
                'actor' => $actor,
                'reason' => $data['reason'] ?? null,
                'created_at' => now(),
            ]);

            return $verification->fresh('user');
        }, 3);

        return response()->json([
            'message' => $data['decision'] === 'approved' ? 'Member verified.' : 'Verification rejected.',
            'item' => $this->submissionPayload($verification),
            'stats' => GenderVerificationService::dashboardStats(),
        ]);
    }

    public function video(int $id)
    {
        $row = Verification::query()->findOrFail($id);
        abort_unless($row->video_path, 404);
        $disk = ($row->meta['storage'] ?? null) === 'local' || Storage::disk('local')->exists($row->video_path)
            ? 'local'
            : 'public';
        abort_unless(Storage::disk($disk)->exists($row->video_path), 404);

        return response()->file(Storage::disk($disk)->path($row->video_path), [
            'Cache-Control' => 'no-store',
            'Referrer-Policy' => 'no-referrer',
        ])->setPrivate();
    }

    public function previewAudience(Request $request)
    {
        $data = $request->validate([
            'audience' => 'nullable|in:male,female,both',
            'targetMode' => 'nullable|in:unverified,verified,all',
            'onlineOnly' => 'nullable|boolean',
            'activeOnly' => 'nullable|boolean',
            'allUnverified' => 'nullable|boolean',
            'memberIds' => 'nullable|array|max:5000',
            'memberIds.*' => 'integer|min:1',
        ]);
        $count = GenderVerificationService::resolveAudienceQuery($data, $data['memberIds'] ?? [])->count();

        return response()->json(['matchCount' => $count]);
    }

    /** @return array<string, mixed> */
    private function submissionPayload(Verification $row): array
    {
        $user = $row->user;
        $meta = is_array($row->meta) ? $row->meta : [];
        $source = (string) ($row->source ?: ($meta['source'] ?? 'onboarding'));
        $videoUrl = null;
        if ($row->video_path) {
            $videoUrl = URL::temporarySignedRoute(
                'admin.gender-verifications.video',
                now()->addMinutes(15),
                ['id' => $row->id]
            );
        }

        return [
            'id' => $row->id,
            'status' => $row->status,
            'source' => $source,
            'sourceLabel' => GenderVerificationService::sourceLabel($source),
            'member' => [
                'id' => $row->user_id,
                'name' => $user?->display_name ?: $user?->name,
                'email' => $user?->email,
                'gender' => $user?->gender,
                'verified' => GenderVerificationService::isGenderVerified($user ?: new User),
            ],
            'digits' => $meta['digits'] ?? null,
            'submittedAt' => optional($row->created_at)->toIso8601String(),
            'reviewedAt' => optional($row->verified_at)->toIso8601String(),
            'reviewedBy' => $row->reviewed_by,
            'rejectReason' => $meta['rejectReason'] ?? null,
            'videoUrl' => $videoUrl,
            'hasVideo' => (bool) $row->video_path,
        ];
    }
}
