<?php

namespace Tests\Feature;

use App\Models\CallSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RandomCallTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'calling.enabled' => true,
            'calling.audio_enabled' => true,
            'calling.agora.app_id' => str_repeat('a', 32),
            'calling.agora.app_certificate' => str_repeat('b', 32),
        ]);
    }

    public function test_man_random_calls_an_online_woman_who_speaks_his_language(): void
    {
        $active = ['registration_complete' => true, 'status' => 'active', 'last_seen_at' => now()];
        $caller = User::factory()->create(['gender' => 'Man', 'coins' => 1000, 'languages' => ['Hindi']] + $active);
        $female = ['gender' => 'Woman', 'voice_enabled' => true] + $active;
        User::factory()->create(['languages' => ['English']] + $female);
        Sanctum::actingAs($caller);
        $this->postJson('/api/calls/random', ['kind' => 'audio'])->assertNotFound();

        $eligible = User::factory()->create(['languages' => ['Hindi']] + $female);
        $this->postJson('/api/calls/random', ['kind' => 'audio'])
            ->assertOk()->assertJsonPath('call.profile.id', $eligible->id);
    }

    public function test_woman_can_only_random_call_an_online_available_man_with_enough_credit(): void
    {
        $active = ['registration_complete' => true, 'status' => 'active', 'last_seen_at' => now()];
        $caller = User::factory()->create(['gender' => 'Woman', 'coins' => 0, 'languages' => ['English'], 'pref_languages' => ['Hindi']] + $active);
        $male = ['gender' => 'Man', 'coins' => 1000, 'voice_enabled' => false, 'languages' => ['Hindi']] + $active;
        User::factory()->create(['coins' => 0.5] + $male);
        User::factory()->create(['languages' => ['English']] + $male);
        User::factory()->create(['last_seen_at' => now()->subDay()] + $male);
        $busy = User::factory()->create($male);
        $other = User::factory()->create(['gender' => 'Woman'] + $active);
        CallSession::create([
            'caller_id' => $busy->id,
            'callee_id' => $other->id,
            'kind' => 'audio',
            'status' => 'started',
            'started_at' => now(),
        ]);

        Sanctum::actingAs($caller);
        $this->postJson('/api/calls/random', ['kind' => 'audio'])->assertNotFound();

        $eligible = User::factory()->create($male);
        $this->postJson('/api/calls/random', ['kind' => 'audio'])
            ->assertOk()
            ->assertJsonPath('call.profile.id', $eligible->id)
            ->assertJsonPath('call.payerId', $eligible->id)
            ->assertJsonPath('call.partnerNeedsCoins', false);
        $this->postJson('/api/calls/random', ['kind' => 'audio'])->assertConflict();
    }
}
