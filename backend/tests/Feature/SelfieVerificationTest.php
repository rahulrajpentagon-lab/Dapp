<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\WithdrawalRequest;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SelfieVerificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_can_finish_without_a_selfie_or_profile_photo(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('placeholders/woman.png', 'woman avatar');
        Storage::disk('public')->put('placeholders/man.png', 'man avatar');

        foreach (['Woman' => 'woman avatar', 'Man' => 'man avatar'] as $gender => $avatar) {
            $user = User::factory()->create(['gender' => $gender, 'verified' => false, 'status' => 'active']);
            Sanctum::actingAs($user);

            $this->postJson('/api/register/complete', [
                'gender' => $gender,
                'displayName' => 'New member',
                'dob' => '2000-01-01',
                'languages' => ['English'],
                'termsAccepted' => true,
                'photos' => [],
            ])->assertOk()
                ->assertJsonPath('user.selfieStatus', 'Not required')
                ->assertJsonPath('user.verified', $gender === 'Man')
                ->assertJsonPath('user.registrationComplete', true);

            $this->assertSame($avatar, Storage::disk('public')->get($user->fresh()->photos[0]));
            $this->assertFalse($user->verifications()->exists());
        }
    }

    public function test_selfie_only_uploads_are_saved_for_admin_review(): void
    {
        Storage::fake('public');

        foreach (['multipart', 'base64'] as $transport) {
            $user = User::factory()->create(['gender' => 'Woman', 'verified' => false, 'status' => 'active']);
            Sanctum::actingAs($user);
            $photo = UploadedFile::fake()->image('selfie.jpg');

            $response = $transport === 'multipart'
                ? $this->post('/api/register/verification', ['snapshot' => $photo], ['Accept' => 'application/json'])
                : $this->postJson('/api/register/verification', [
                    'snapshot_base64' => 'data:image/jpeg;base64,'.base64_encode(file_get_contents($photo->getPathname())),
                ]);

            $response->assertOk()
                ->assertJsonPath('verification.status', 'pending')
                ->assertJsonPath('verification.videoUrl', null)
                ->assertJsonPath('user.selfieStatus', 'Pending review');

            $attempt = $user->verifications()->firstOrFail();
            Storage::disk('public')->assertExists($attempt->snapshot_path);
            $this->assertNotNull($response->json('verification.snapshotUrl'));
            $this->assertFalse($user->fresh()->verified);
        }
    }

    public function test_missing_and_invalid_selfies_do_not_create_verification_attempts(): void
    {
        Storage::fake('public');
        $user = User::factory()->create(['gender' => 'Woman', 'verified' => false, 'status' => 'active']);
        Sanctum::actingAs($user);

        foreach ([[], ['snapshot_base64' => 'data:image/jpeg;base64,'.base64_encode('not an image')]] as $payload) {
            $this->postJson('/api/register/verification', $payload)->assertUnprocessable();
        }

        $this->assertFalse($user->verifications()->exists());
    }

    public function test_member_review_exposes_the_video_and_profile_approval_updates_the_member_session(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $member = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'verified' => false, 'selfie_status' => 'Pending review',
        ]);
        $withdrawal = WithdrawalRequest::create([
            'user_id' => $member->id, 'amount' => 100, 'status' => 'pending',
            'verification_video_path' => 'withdrawal-verifications/review.mp4',
            'verification_digits' => [4, 2, 1],
        ]);
        Sanctum::actingAs($member);
        $endpoint = '/api/admin/users/'.$member->id;

        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.verified', false);
        $this->getJson($endpoint.'/review', $admin)->assertOk()->assertJsonPath('user.verified', 'Pending review');
        $this->getJson($endpoint.'/payout-verification')->assertUnauthorized();
        $this->getJson($endpoint.'/payout-verification', $admin)->assertOk()
            ->assertJsonPath('withdrawal.verification.digits', [4, 2, 1])
            ->assertJsonStructure(['withdrawal' => ['verification' => ['url']]]);
        $decision = ['decision' => 'approved', 'attemptId' => null, 'selfieStatus' => 'Pending review'];
        $this->postJson($endpoint.'/review', $decision)->assertUnauthorized();
        $this->postJson($endpoint.'/review', ['decision' => 'rejected'] + $decision, $admin)
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson($endpoint.'/review', array_replace($decision, ['selfieStatus' => 'Not started']), $admin)
            ->assertConflict();
        $this->postJson($endpoint.'/review', $decision, $admin)->assertOk()
            ->assertJsonPath('user.verified', 'Verified')->assertJsonPath('reviews.0.decision', 'approved');
        $this->postJson($endpoint.'/review', $decision, $admin)->assertConflict();
        $this->assertDatabaseCount('admin_member_reviews', 1);
        Sanctum::actingAs($member->fresh());
        $this->getJson('/api/auth/me')->assertOk()
            ->assertJsonPath('user.verified', true)->assertJsonPath('user.selfieStatus', 'Verified');
        $this->assertSame('pending', $withdrawal->fresh()->status);
    }
}
