<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DeleteChatTest extends TestCase
{
    use RefreshDatabase;

    public function test_member_can_hide_chat_from_their_inbox_only(): void
    {
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $peer = User::factory()->create([
            'gender' => 'Man',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $conversation = Conversation::create([
            'user_one_id' => $member->id,
            'user_two_id' => $peer->id,
            'last_message_at' => now(),
        ]);
        Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $peer->id,
            'body' => 'Hello',
        ]);

        Sanctum::actingAs($member);
        $this->getJson('/api/chats')->assertOk()->assertJsonCount(1, 'conversations');

        $this->deleteJson('/api/chats/'.$conversation->id)
            ->assertOk()
            ->assertJsonPath('id', $conversation->id);

        $this->getJson('/api/chats')->assertOk()->assertJsonCount(0, 'conversations');

        Sanctum::actingAs($peer);
        $this->getJson('/api/chats')->assertOk()->assertJsonCount(1, 'conversations');
    }

    public function test_new_message_restores_a_hidden_chat_for_the_peer(): void
    {
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
            'chat_enabled' => true,
            'voice_enabled' => true,
            'video_enabled' => true,
        ]);
        $peer = User::factory()->create([
            'gender' => 'Man',
            'status' => 'active',
            'registration_complete' => true,
            'coins' => 500,
        ]);
        $conversation = Conversation::create([
            'user_one_id' => $member->id,
            'user_two_id' => $peer->id,
            'last_message_at' => now(),
        ]);

        $member->forceFill([
            'settings' => ['hiddenConversations' => [(int) $conversation->id]],
        ])->save();

        Sanctum::actingAs($member);
        $this->getJson('/api/chats')->assertOk()->assertJsonCount(0, 'conversations');

        Sanctum::actingAs($peer);
        $this->postJson('/api/chats/'.$conversation->id.'/messages', ['body' => 'Back again'])
            ->assertOk();

        Sanctum::actingAs($member->fresh());
        $this->getJson('/api/chats')->assertOk()->assertJsonCount(1, 'conversations');
    }
}
