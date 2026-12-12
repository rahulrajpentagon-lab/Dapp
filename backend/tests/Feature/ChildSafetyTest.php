<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\AdminAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ChildSafetyTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_policy_and_footer_are_available_signed_out(): void
    {
        $this->get('/child-safety')->assertOk()
            ->assertSee('Child Safety Standards')->assertSee('info@ixoya.com')
            ->assertSee('CSAE')->assertSee('CSAM')->assertSee('18');
        $this->get('/policies/footer')->assertOk()->assertSee('/child-safety');
    }

    public function test_new_registration_requires_an_adult_birth_date(): void
    {
        Sanctum::actingAs(User::factory()->create(['registration_complete' => false, 'status' => 'active']));
        $payload = ['gender' => 'Man', 'termsAccepted' => true, 'languages' => ['English']];
        $this->postJson('/api/register/complete', $payload)->assertUnprocessable()->assertJsonValidationErrors('dob');
        $this->postJson('/api/register/complete', $payload + [
            'dob' => today('Asia/Kolkata')->subYearsNoOverflow(18)->addDay()->format('Y-m-d'),
        ])->assertUnprocessable()->assertJsonValidationErrors('dob');
        $this->getJson('/api/discover')->assertForbidden();
        $this->postJson('/api/register/complete', $payload + [
            'dob' => today('Asia/Kolkata')->subYearsNoOverflow(18)->format('Y-m-d'),
        ])->assertOk()->assertJsonPath('user.registrationComplete', true);
    }

    public function test_priority_reporting_and_staff_moderation_preserve_a_restricted_audit(): void
    {
        config(['app.admin_email' => 'staff@example.test', 'app.admin_key' => 'test-admin-key', 'app.demo_otp' => '111111']);
        Storage::fake('public');
        Storage::fake('local');
        [$reporter, $member, $unrelated] = User::factory()->count(3)->create(['registration_complete' => true, 'status' => 'active']);
        $conversation = Conversation::create(['user_one_id' => $reporter->id, 'user_two_id' => $member->id]);
        $other = Conversation::create(['user_one_id' => $member->id, 'user_two_id' => $unrelated->id]);
        $path = 'chat-media/'.$member->id.'/test-image.jpg';
        Storage::disk('public')->put($path, 'harmless test fixture');
        $message = Message::create(['conversation_id' => $conversation->id, 'sender_id' => $member->id, 'type' => 'image', 'body' => '', 'meta' => ['path' => $path]]);
        $outside = Message::create(['conversation_id' => $other->id, 'sender_id' => $member->id, 'type' => 'text', 'body' => 'Unrelated test']);
        $member->createToken('test');
        Sanctum::actingAs($reporter);

        $endpoint = '/api/profile/'.$member->id.'/report';
        $this->postJson($endpoint, ['reason' => 'child_grooming', 'messageId' => $outside->id])->assertNotFound();
        $id = $this->postJson($endpoint, ['reason' => 'child_grooming', 'messageId' => $message->id])
            ->assertCreated()->json('reference');
        Storage::disk('local')->assertExists('moderation-evidence/messages/'.$message->id.'.media');

        $queue = '/api/admin/child-safety';
        $key = ['X-Admin-Key' => 'test-admin-key'];
        $this->getJson($queue, $key)->assertUnauthorized();
        AdminAccount::create(['email' => 'staff@example.test', 'is_owner' => true])
            ->forceFill(['password' => 'safety-test-password'])->save();
        $login = $this->postJson('/api/admin/login', [
            'email' => 'staff@example.test', 'password' => 'safety-test-password',
        ])->assertOk();
        $headers = [
            'X-Admin-Key' => $login->json('token'),
            'X-Child-Safety-Session' => $login->json('childSafetySession'),
        ];
        $this->getJson($queue, $key + ['X-Child-Safety-Session' => $login->json('childSafetySession')])
            ->assertUnauthorized();

        $this->getJson($queue, $headers)->assertOk()->assertJsonPath('urgent', 1)
            ->assertJsonPath('reports.data.0.priority', 'urgent');
        $case = $queue.'/'.$id;
        $this->patchJson($case, ['action' => 'change_status', 'status' => 'investigating'], $headers)->assertOk();
        $this->patchJson($case, ['action' => 'suspend'], $headers)->assertOk();
        $this->assertSame('suspended', $member->fresh()->status);
        $this->assertCount(0, $member->tokens()->get());
        $this->patchJson($case, ['action' => 'remove_content'], $headers)->assertOk();
        Storage::disk('public')->assertMissing($path);
        Storage::disk('local')->assertExists('moderation-evidence/messages/'.$message->id.'.media');
        $this->assertNull($message->fresh()->toChatArray($reporter->id)['image']);
        $this->patchJson($case, ['action' => 'record_referral', 'authority' => 'Test authority', 'reference' => 'TEST-1'], $headers)->assertOk();
        $this->getJson($case, $headers)->assertOk()->assertJsonPath('report.status', 'escalated')
            ->assertJsonFragment(['reference' => 'TEST-1']);
        $this->assertDatabaseHas('report_audit_events', ['report_id' => $id, 'action' => 'remove_content']);
        $this->deleteJson($queue.'/session', [], $headers)->assertNoContent();
        $this->getJson($case, $headers)->assertUnauthorized();
    }
}
