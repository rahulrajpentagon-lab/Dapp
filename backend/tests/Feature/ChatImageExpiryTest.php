<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Support\ChatPrivacy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ChatImageExpiryTest extends TestCase
{
    use RefreshDatabase;

    public function test_viewing_an_image_sets_js_safe_expiry_and_hides_after_ttl(): void
    {
        $sender = User::factory()->create([
            'gender' => 'Man',
            'status' => 'active',
            'registration_complete' => true,
            'coins' => 500,
        ]);
        $recipient = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'chat_enabled' => true,
        ]);
        $conversation = Conversation::create([
            'user_one_id' => $sender->id,
            'user_two_id' => $recipient->id,
            'last_message_at' => now(),
        ]);
        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $sender->id,
            'type' => 'image',
            'body' => '',
            'meta' => [
                'path' => 'chat-media/1/demo.jpg',
                'url' => 'https://example.test/demo.jpg',
            ],
            'expires_at' => null,
        ]);

        Sanctum::actingAs($recipient);
        $response = $this->postJson('/api/chats/'.$conversation->id.'/messages/'.$message->id.'/view-image')
            ->assertOk();

        $expiresAt = $response->json('expiresAt');
        $this->assertIsString($expiresAt);
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $expiresAt);
        $this->assertSame($expiresAt, $response->json('message.expiresAt'));

        $message->forceFill([
            'expires_at' => now()->subSecond(),
        ])->save();

        $thread = $this->getJson('/api/chats/'.$conversation->id)->assertOk();
        $this->assertSame([], $thread->json('conversation.messages'));
        $this->assertContains($message->id, $thread->json('conversation.deletedIds'));

        $fresh = $message->fresh();
        $this->assertTrue((bool) ($fresh->meta['deleted_for_recipient'] ?? false));
    }

    public function test_image_view_ttl_is_at_least_five_seconds(): void
    {
        $this->assertGreaterThanOrEqual(5, ChatPrivacy::imageViewTtlSeconds());
    }
}
