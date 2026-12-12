<?php

namespace Tests\Feature;

use App\Models\AdminAccount;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\AdminSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SupportChatTest extends TestCase
{
    use RefreshDatabase;

    private function admin(string $email, bool $owner = false): array
    {
        config(['app.admin_email' => 'owner@example.test', 'app.admin_key' => 'test-service-key']);
        $account = AdminAccount::create(['email' => $email, 'is_owner' => $owner]);
        $account->forceFill(['password' => 'test-support-password'])->save();

        return ['X-Admin-Key' => AdminSession::issue($account)];
    }

    public function test_support_thread_is_private_free_and_compatible_with_existing_tickets(): void
    {
        Http::fake(['exp.host/*' => Http::response(['data' => [['status' => 'ok']]])]);
        $owner = $this->admin('owner@example.test', true);
        $staff = $this->admin('staff@example.test');
        $member = User::factory()->create(['status' => 'active', 'gender' => 'Man', 'coins' => 0, 'expo_push_token' => 'ExpoPushToken[test-token]']);
        Sanctum::actingAs($member);
        $id = $this->postJson('/api/support/chat')->assertOk()->json('id');
        $this->postJson('/api/support/chat')->assertJsonPath('id', $id);
        $path = '/api/support/chat/'.$id;
        $adminPath = '/api/admin/support-chat/threads/'.$id;

        $this->getJson($path)->assertOk()->assertJsonCount(1, 'messages')->assertJsonPath('messages.0.author', 'system');
        $this->getJson('/api/support/tickets')->assertJsonPath('total', 0);
        $this->getJson($adminPath, $staff)->assertForbidden();
        $this->getJson($adminPath, ['X-Admin-Key' => 'test-service-key'])->assertForbidden();

        $draft = ['text' => 'Please check my account.', 'requestId' => (string) Str::uuid()];
        $messageId = $this->postJson($path.'/messages', $draft)->assertCreated()->json('message.id');
        $this->postJson($path.'/messages', $draft)->assertCreated()->assertJsonPath('message.id', $messageId);
        $this->getJson('/api/admin/support-chat/overview', $owner)->assertOk()->assertJsonPath('unread', 1)
            ->assertJsonPath('counts.new', 1)->assertJsonPath('online', true);
        $this->getJson('/api/admin/support-chat/threads?q='.$member->id, $owner)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson($adminPath, $owner)->assertOk()->assertJsonPath('member.finance.balance', 0);

        $this->postJson($adminPath.'/read', ['through' => $messageId], $owner)->assertNoContent();
        $this->postJson($adminPath.'/typing', [], $owner)->assertNoContent();
        $this->getJson($path)->assertOk()->assertJsonPath('adminReadId', $messageId)->assertJsonPath('typing', true);
        $this->postJson($adminPath.'/messages', ['text' => 'Private note', 'internal' => true, 'requestId' => (string) Str::uuid()], $owner)->assertCreated();
        $response = ['text' => 'We are looking into this.', 'requestId' => (string) Str::uuid()];
        $reply = $this->postJson($adminPath.'/messages', $response, $owner)->assertCreated()->json('message.id');
        $this->postJson($adminPath.'/messages', $response, $owner)->assertCreated()->assertJsonPath('message.id', $reply);
        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => $request[0]['data']['href'] === '/app/support/chat/'.$id
            && $request[0]['body'] === 'You have a new support reply');
        $this->getJson($path)->assertOk()->assertJsonCount(3, 'messages')->assertJsonPath('support.unread', 1)
            ->assertJsonMissing(['text' => 'Private note']);
        $this->postJson($path.'/read', ['through' => $reply])->assertNoContent();
        $this->getJson('/api/support/chat/summary')->assertJsonPath('unread', 0);
        $this->patchJson($adminPath, ['status' => 'solved', 'category' => 'Account & Login'], $owner)->assertNoContent();
        $this->postJson($path.'/messages', ['text' => 'I still need help.', 'requestId' => (string) Str::uuid()])->assertCreated();
        $this->getJson($path)->assertJsonPath('status', 'reopened');
        $this->assertDatabaseCount('coin_transactions', 0);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'coins' => 0]);

        Sanctum::actingAs(User::factory()->create(['status' => 'active', 'gender' => 'Woman']));
        $this->getJson($path)->assertNotFound();
        $this->postJson($path.'/messages', $draft)->assertNotFound();
        $this->postJson('/api/support/chat')->assertOk()->assertJsonMissing(['id' => $id]);
    }

    public function test_only_authorized_staff_and_the_member_can_download_support_media_and_retention_removes_it(): void
    {
        Storage::fake('local');
        $owner = $this->admin('owner@example.test', true);
        $staff = $this->admin('staff@example.test');
        $settings = $this->getJson('/api/admin/support-chat/settings', $owner)->assertOk()->json('settings');
        $this->putJson('/api/admin/support-chat/settings', [...$settings, 'allowedAdmins' => ['staff@example.test'], 'retentionDays' => 30], $owner)->assertOk();
        $this->getJson('/api/admin/support-chat/settings', $staff)->assertForbidden();

        $member = User::factory()->create(['status' => 'active', 'gender' => 'Woman', 'coins' => 0]);
        Sanctum::actingAs($member);
        $id = $this->postJson('/api/support/chat')->assertOk()->json('id');
        $path = '/api/support/chat/'.$id;
        $adminPath = '/api/admin/support-chat/threads/'.$id;
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4m8AAAAASUVORK5CYII=');
        $photo = UploadedFile::fake()->createWithContent('photo.png', $png);
        $attachment = $this->post($path.'/messages', ['kind' => 'image', 'file' => $photo, 'requestId' => (string) Str::uuid()], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('message.mime', 'image/png')->json('message.attachment');
        $this->get('/api'.$attachment)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $staffData = $this->getJson($adminPath, $staff)->assertOk()->assertJsonMissingPath('member.finance');
        $staffAttachment = collect($staffData->json('messages'))->firstWhere('kind', 'image')['attachment'];
        $this->get('/api'.$staffAttachment, $staff)->assertOk();
        Sanctum::actingAs(User::factory()->create(['status' => 'active']));
        $this->get('/api'.$attachment)->assertNotFound();

        $this->patchJson($adminPath, ['status' => 'awaiting_user', 'assigned' => 'staff@example.test'], $owner)->assertNoContent();
        $this->travel(73)->hours();
        $this->artisan('support:maintain-chat')->assertSuccessful();
        $this->assertDatabaseHas('support_tickets', ['id' => $id, 'status' => 'not_responding']);
        $owner = ['X-Admin-Key' => AdminSession::issue(AdminAccount::where('email', 'owner@example.test')->firstOrFail())];
        $this->patchJson($adminPath, ['status' => 'closed'], $owner)->assertNoContent();
        $this->travel(31)->days();
        $this->artisan('support:maintain-chat')->assertSuccessful();
        $this->assertNull(SupportTicket::find($id));
        $this->assertSame([], Storage::disk('local')->allFiles());
    }
}
