<?php

namespace Tests\Feature;

use App\Models\CallSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CityDiscoveryTest extends TestCase
{
    use RefreshDatabase;

    public function test_manual_city_drives_nearby_results_and_recommendations(): void
    {
        $member = User::factory()->create(['registration_complete' => true, 'status' => 'active', 'gender' => 'Man', 'languages' => ['Malayalam']]);
        $city = User::factory()->create([
            'registration_complete' => true, 'status' => 'active', 'gender' => 'Woman', 'languages' => ['Malayalam'],
            'dob' => '1996-01-01', 'country' => 'India', 'state' => 'Kerala',
            'city' => 'Kochi', 'distance_km' => 90,
        ]);
        $remote = User::factory()->create([
            'registration_complete' => true, 'status' => 'active', 'gender' => 'Woman', 'languages' => ['Malayalam'],
            'dob' => '1997-01-01', 'country' => 'India', 'state' => 'Karnataka',
            'city' => 'Kochi', 'distance_km' => 1,
        ]);
        Sanctum::actingAs($member);

        $this->getJson('/api/discover?filter=nearby&locality=city')->assertOk()->assertJsonCount(0, 'profiles');
        $this->patchJson('/api/profile/me/city', ['city' => 'Kochi', 'state' => 'Kerala', 'country' => 'India'])
            ->assertOk()->assertJsonPath('location.city', 'Kochi');
        $this->assertSame('Kochi', $member->fresh()->city);
        $this->getJson('/api/discover?filter=nearby&locality=city')->assertOk()
            ->assertJsonCount(1, 'profiles')->assertJsonPath('profiles.0.id', $city->id)
            ->assertJsonPath('profiles.0.distanceKm', null);
        $this->getJson('/api/discover?filter=all&locality=city')->assertOk()
            ->assertJsonPath('profiles.0.id', $city->id)->assertJsonPath('profiles.1.id', $remote->id);
    }

    public function test_discover_excludes_retired_real_meet_and_keeps_language_sorting(): void
    {
        $member = User::factory()->create([
            'gender' => 'Man', 'status' => 'active', 'registration_complete' => true,
            'languages' => ['English'], 'pref_languages' => ['Hindi', 'Tamil'],
        ]);
        $base = [
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'dob' => now()->subYears(25)->toDateString(), 'interests' => ['Real Meet'],
        ];
        $singleMatch = User::factory()->create($base + ['languages' => ['Hindi'], 'last_seen_at' => now()]);
        $doubleMatch = User::factory()->create($base + ['languages' => ['Hindi', 'Tamil'], 'last_seen_at' => now()->subDay()]);
        $registrationMatch = User::factory()->create($base + ['languages' => ['English']]);
        User::factory()->create(['dob' => now('Asia/Kolkata')->subYears(51)->toDateString(), 'languages' => ['English']] + $base);
        User::factory()->create(['interests' => ['Travel'], 'languages' => ['Hindi']] + $base);
        Sanctum::actingAs($member);

        $this->getJson('/api/discover?filter=real_meet')->assertOk()->assertJsonCount(0, 'profiles');
        $this->getJson('/api/discover')
            ->assertOk()->assertJsonCount(1, 'profiles')
            ->assertJsonPath('profiles.0.id', $registrationMatch->id);
        $this->getJson('/api/discover?languages=All')
            ->assertOk()->assertJsonCount(4, 'profiles');
        $this->getJson('/api/discover?languages=Hindi,Tamil')
            ->assertOk()->assertJsonCount(3, 'profiles')
            ->assertJsonPath('profiles.0.id', $doubleMatch->id);
        $this->getJson('/api/discover?languages=Hindi,Tamil&sort=recently_active')
            ->assertOk()->assertJsonPath('profiles.0.id', $singleMatch->id);
    }

    public function test_premium_only_returns_online_rated_members_matching_selected_services(): void
    {
        $member = User::factory()->create(['registration_complete' => true, 'status' => 'active', 'gender' => 'Man', 'languages' => ['Malayalam']]);
        $base = [
            'registration_complete' => true, 'status' => 'active', 'gender' => 'Woman', 'languages' => ['Malayalam'],
            'dob' => now()->subYears(25)->toDateString(),
            'voice_enabled' => true, 'distance_km' => 900, 'last_seen_at' => now(),
        ];
        $first = User::factory()->create(array_replace($base, ['rating_avg' => 4.8]));
        $second = User::factory()->create(array_replace($base, ['rating_avg' => 4.2]));
        User::factory()->create(array_replace($base, ['rating_avg' => 5, 'last_seen_at' => now()->subDay()]));
        User::factory()->create(array_replace($base, ['rating_avg' => 5, 'voice_enabled' => false, 'video_enabled' => true]));
        User::factory()->create(array_replace($base, ['rating_avg' => 0]));
        Sanctum::actingAs($member);

        $this->getJson('/api/discover?filter=premium&language=Malayalam&age_min=18&age_max=40&distance=anywhere&services=audio')
            ->assertOk()->assertJsonCount(2, 'profiles')
            ->assertJsonPath('profiles.0.id', $first->id)
            ->assertJsonPath('profiles.1.id', $second->id);
    }

    public function test_premium_for_women_ranks_rated_online_language_matches_who_are_free_to_call(): void
    {
        $viewer = User::factory()->create([
            'registration_complete' => true, 'status' => 'active', 'gender' => 'Woman',
            'languages' => ['English'], 'pref_languages' => ['Malayalam'],
        ]);
        $attributes = [
            'registration_complete' => true, 'status' => 'active', 'gender' => 'Man', 'languages' => ['Malayalam'],
            'dob' => now()->subYears(25)->toDateString(), 'last_seen_at' => now(), 'rating_avg' => 5,
        ];
        $highestRated = User::factory()->create([
            'rating_avg' => 4.8, 'last_seen_at' => now()->subSeconds(10),
        ] + $attributes);
        $nextRated = User::factory()->create(['rating_avg' => 4.2] + $attributes);
        User::factory()->create(['last_seen_at' => now()->subDay()] + $attributes);
        User::factory()->create(['languages' => ['English']] + $attributes);
        User::factory()->create(['rating_avg' => 0] + $attributes);
        $ringing = User::factory()->create($attributes);
        $connected = User::factory()->create($attributes);
        CallSession::create([
            'caller_id' => $ringing->id, 'callee_id' => User::factory()->create()->id,
            'kind' => 'audio', 'status' => 'started', 'started_at' => now(),
        ]);
        CallSession::create([
            'caller_id' => User::factory()->create()->id, 'callee_id' => $connected->id,
            'kind' => 'video', 'status' => 'connected', 'started_at' => now(),
        ]);
        Sanctum::actingAs($viewer);

        $this->getJson('/api/discover?filter=premium&distance=anywhere&sort=recently_active&languages=Malayalam')
            ->assertOk()->assertJsonCount(2, 'profiles')
            ->assertJsonPath('profiles.0.id', $highestRated->id)
            ->assertJsonPath('profiles.1.id', $nextRated->id);
    }
}
