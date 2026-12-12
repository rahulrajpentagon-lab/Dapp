<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Models\User;
use App\Models\Verification;
use App\Models\WithdrawalRequest;
use App\Services\GenderVerificationService;
use App\Support\CoinBilling;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Throwable;

class GenderVerificationController extends Controller
{
    public function pending(Request $request)
    {
        $user = $request->user();
        $prompt = GenderVerificationService::pendingAdminPrompt($user);
        $pendingSubmission = Verification::query()
            ->where('user_id', $user->id)
            ->where('status', 'pending')
            ->latest('id')
            ->first();

        return response()->json([
            'verified' => GenderVerificationService::isGenderVerified($user),
            'pendingSubmission' => (bool) $pendingSubmission,
            'pendingSubmissionId' => $pendingSubmission?->id,
            'adminRequest' => $prompt,
            'shouldOpenVerification' => (bool) $prompt && ! $pendingSubmission,
            'adminInitiatedEnabled' => GenderVerificationService::adminInitiatedEnabled(),
        ]);
    }

    public function challenge(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'purpose' => 'nullable|in:admin,withdrawal',
        ]);
        $purpose = $data['purpose'] ?? 'admin';

        abort_if(
            Verification::query()->where('user_id', $user->id)->where('status', 'pending')->exists(),
            409,
            'A verification video is already under review.'
        );

        if ($purpose === 'withdrawal') {
            abort_unless(CoinBilling::isWoman($user), 422, 'Withdrawals are available for women members.');
            abort_unless(CoinBilling::hasBankDetails($user), 422, 'Add your bank details before requesting a withdrawal.');
            abort_unless(CoinBilling::bankAccountVerified($user), 422, 'Your bank account must be verified before withdrawals.');
            abort_unless(AppSetting::payoutVideoVerificationEnabled(), 409, 'Video verification is disabled.');
            if (GenderVerificationService::withdrawalVideoSatisfied($user)) {
                abort(409, 'Your account is already verified for payouts.');
            }
            $available = (float) CoinBilling::earningsPayload($user)['availableInr'];
            abort_if($available < CoinBilling::minWithdrawInr(), 422, 'Your available earnings are below the withdrawal minimum.');
            $source = GenderVerificationService::SOURCE_WITHDRAWAL;
        } else {
            $prompt = GenderVerificationService::pendingAdminPrompt($user);
            abort_unless($prompt, 409, 'No active gender verification request.');
            $source = (string) $prompt['source'];
        }

        $challenge = GenderVerificationService::issueChallenge($user, $source);

        return response()->json($challenge)->header('Cache-Control', 'no-store');
    }

    public function submit(Request $request)
    {
        $data = $request->validate([
            'challengeId' => 'required|uuid',
            'digits' => 'required|string|regex:/^[0-9]{3}$/D',
            'video' => 'required|file|mimetypes:video/webm,video/mp4,video/quicktime,application/mp4|max:8192',
            'purpose' => 'nullable|in:admin,withdrawal',
        ]);
        $userId = $request->user()->id;
        $challengeKey = 'gender_challenge:'.$data['challengeId'];
        $legacyKey = 'payout_challenge:'.$data['challengeId'];
        $storedPath = null;

        try {
            $row = DB::transaction(function () use ($data, $userId, $challengeKey, $legacyKey, &$storedPath) {
                $user = User::query()->lockForUpdate()->findOrFail($userId);
                $existing = Verification::query()
                    ->where('user_id', $userId)
                    ->where('meta->challengeId', $data['challengeId'])
                    ->first();
                if ($existing) {
                    return $existing;
                }

                abort_if(
                    Verification::query()->where('user_id', $userId)->where('status', 'pending')->exists(),
                    409,
                    'A verification video is already under review.'
                );

                $challenge = Cache::get($challengeKey) ?: Cache::get($legacyKey);
                abort_unless($challenge && (int) $challenge['user'] === $userId
                    && (Cache::get('gender_active_challenge:'.$userId) === $data['challengeId']
                        || Cache::get('payout_active_challenge:'.$userId) === $data['challengeId'])
                    && implode('', $challenge['digits']) === $data['digits']
                    && now()->timestamp >= $challenge['issued'] + 5,
                    422, 'This verification attempt is invalid or expired. Record a new video.');

                $source = (string) ($challenge['source'] ?? GenderVerificationService::SOURCE_ADMIN);
                $prompt = GenderVerificationService::pendingAdminPrompt($user);
                $requestId = $prompt['requestId'] ?? null;
                $campaignId = $prompt['campaignId'] ?? null;
                if ($source === GenderVerificationService::SOURCE_WITHDRAWAL) {
                    abort_unless(CoinBilling::isWoman($user), 422, 'Withdrawals are available for women members.');
                    if (GenderVerificationService::withdrawalVideoSatisfied($user)) {
                        abort(409, 'Your account is already verified for payouts.');
                    }
                } else {
                    abort_unless($prompt, 409, 'No active gender verification request.');
                    $source = (string) $prompt['source'];
                }

                $storedPath = $data['video']->store('verifications/'.$userId, 'local');
                abort_unless($storedPath, 500, 'Could not save the verification video. Try again.');

                $verification = Verification::create([
                    'user_id' => $userId,
                    'status' => 'pending',
                    'source' => $source,
                    'campaign_id' => $campaignId,
                    'request_id' => $requestId,
                    'detected_gender' => $user->gender,
                    'video_path' => $storedPath,
                    'duration_seconds' => 5,
                    'meta' => [
                        'challengeId' => $data['challengeId'],
                        'digits' => $challenge['digits'],
                        'source' => $source,
                        'sourceLabel' => GenderVerificationService::sourceLabel($source),
                        'storage' => 'local',
                        'claimedGender' => $user->gender,
                    ],
                ]);

                $user->selfie_status = 'Pending review';
                $user->save();

                if ($requestId && Schema::hasTable('gender_verification_requests')) {
                    DB::table('gender_verification_requests')->where('id', $requestId)->update([
                        'status' => 'submitted',
                        'submitted_at' => now(),
                        'verification_id' => $verification->id,
                        'updated_at' => now(),
                    ]);
                }

                // Keep zero-amount withdrawal row for women withdrawal reviews in existing admin UI.
                if ($source === GenderVerificationService::SOURCE_WITHDRAWAL) {
                    WithdrawalRequest::create([
                        'user_id' => $userId,
                        'amount' => 0,
                        'status' => 'pending',
                        'note' => 'payout_verification',
                        'bank_snapshot' => [
                            'legalName' => $user->legal_name,
                            'bankName' => $user->bank_name,
                            'accountNumber' => $user->account_number,
                            'ifsc' => $user->ifsc,
                        ],
                        'verification_challenge' => $data['challengeId'],
                        'verification_digits' => $challenge['digits'],
                        'verification_video_path' => $storedPath,
                    ]);
                }

                return $verification;
            });
        } catch (Throwable $error) {
            if ($storedPath) {
                Storage::disk('local')->delete($storedPath);
            }
            throw $error;
        }

        Cache::forget($challengeKey);
        Cache::forget($legacyKey);
        CoinBilling::forgetAdminMoneyCaches();

        return response()->json([
            'message' => 'Verification in progress',
            'verification' => [
                'id' => $row->id,
                'status' => $row->status,
                'source' => $row->source,
                'sourceLabel' => GenderVerificationService::sourceLabel((string) $row->source),
            ],
        ]);
    }
}
