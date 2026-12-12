<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ChatOpeningTest extends TestCase
{
    use RefreshDatabase;

    public function test_opening_a_chat_can_return_its_messages_in_one_request(): void
    {
        $member = User::factory()->create(['gender' => 'Woman', 'status' => 'active', 'registration_complete' => true]);
        $peer = User::factory()->create(['gender' => 'Man', 'status' => 'active', 'registration_complete' => true]);
        $conversation = Conversation::create(['user_one_id' => $member->id, 'user_two_id' => $peer->id]);
        $incoming = Message::create(['conversation_id' => $conversation->id, 'sender_id' => $peer->id, 'body' => 'Hello']);
        Message::create([
            'conversation_id' => $conversation->id, 'sender_id' => $peer->id, 'type' => 'image', 'body' => '',
            'expires_at' => now()->subMinute(),
        ]);
        Sanctum::actingAs($member);

        $this->getJson('/api/chats')->assertOk()->assertJsonPath('conversations.0.lastMessage.text', 'Hello');
        $this->postJson('/api/chats/start/'.$peer->id.'?thread=1')->assertOk()
            ->assertJsonPath('conversationId', $conversation->id)
            ->assertJsonPath('conversation.profile.id', $peer->id)
            ->assertJsonCount(1, 'conversation.messages')
            ->assertJsonPath('conversation.messages.0.id', $incoming->id);
        $this->assertTrue((bool) $incoming->fresh()->is_read);
        $this->postJson('/api/chats/start/'.$peer->id)->assertOk()
            ->assertJsonPath('conversationId', $conversation->id)->assertJsonStructure(['wallet', 'usage']);
        $this->assertDatabaseCount('conversations', 1);
    }
}
