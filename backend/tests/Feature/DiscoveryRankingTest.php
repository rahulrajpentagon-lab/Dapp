<?php

namespace Tests\Feature;

use App\Models\AppSetting;
use App\Models\User;
use App\Support\DiscoveryRanking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DiscoveryRankingTest extends TestCase
{
    use RefreshDatabase;

    public function test_member_profile_uses_discovery_compatibility_and_saved_likes(): void
    {
        $viewer = User::factory()->create([
            'gender' => 'Man', 'status' => 'active', 'registration_complete' => true,
            'pref_languages' => ['Hindi'], 'interests' => ['Real Direct'],
            'age_min' => 22, 'age_max' => 30,
            'chat_enabled' => true, 'voice_enabled' => true, 'video_enabled' => true,
        ]);
        $member = User::factory()->create([
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'dob' => now()->subYears(25)->toDateString(), 'languages' => ['Hindi'],
            'interests' => ['Real Direct'], 'last_seen_at' => now(), 'verified' => true,
            'chat_enabled' => true, 'voice_enabled' => true, 'video_enabled' => true,
        ]);

        Sanctum::actingAs($viewer);
        $url = '/api/profile/'.$member->id;
        $this->getJson($url)->assertOk()
            ->assertJsonPath('profile.compatibility', 100)
            ->assertJsonPath('profile.sameLanguage', true)
            ->assertJsonPath('profile.interestMatchCount', 1)
            ->assertJsonPath('profile.verified', true)
            ->assertJsonPath('profile.online', true)
            ->assertJsonPath('profile.availableToCall', true)
            ->assertJsonPath('profile.likedByMe', false);
        $this->postJson('/api/discover/'.$member->id.'/like')->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('profile.likedByMe', true);
    }

    public function test_admin_can_update_ranking_settings_and_validation_preserves_the_saved_configuration(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $endpoint = '/api/admin/discovery-catalog';
        $catalog = $this->getJson($endpoint, $admin)->assertOk()->json('catalog');
        $catalog['ranking'] = array_replace(DiscoveryRanking::DEFAULTS, [
            'language' => 60, 'initial' => 10, 'batch' => 15, 'fallback' => false,
        ]);

        $this->putJson($endpoint, $catalog, $admin)->assertOk()
            ->assertJsonPath('ranking.language', 60)->assertJsonPath('ranking.fallback', false);
        $catalog['ranking']['batch'] = 0;
        $this->putJson($endpoint, $catalog, $admin)->assertUnprocessable()->assertJsonValidationErrors('ranking.batch');
        $this->getJson($endpoint, $admin)->assertOk()->assertJsonPath('ranking.batch', 15);
    }

    public function test_cursor_includes_fallback_members_and_rechecks_eligibility_without_reordering(): void
    {
        $viewer = User::factory()->create([
            'gender' => 'Man', 'status' => 'active', 'registration_complete' => true,
            'languages' => ['English'], 'pref_languages' => ['Hindi'],
            'interests' => ['Real Direct'], 'age_min' => 22, 'age_max' => 30, 'voice_enabled' => true,
        ]);
        $base = [
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'dob' => now()->subYears(25)->toDateString(), 'languages' => ['Tamil'],
        ];
        $best = User::factory()->create([
            'languages' => ['Hindi'], 'interests' => ['Real Direct'],
            'last_seen_at' => now(), 'voice_enabled' => true,
        ] + $base);
        $online = User::factory()->create(['last_seen_at' => now()] + $base);
        $offline = User::factory()->count(22)->create(['last_seen_at' => null] + $base);
        $hidden = User::factory()->create(['settings' => ['discovery' => 'hidden']] + $base);
        $blocked = User::factory()->create($base);
        DB::table('blocks')->insert(['user_id' => $blocked->id, 'blocked_user_id' => $viewer->id]);

        Sanctum::actingAs($viewer);
        $endpoint = '/api/discover?paginate=1&distance=anywhere';
        $first = $this->getJson($endpoint)->assertOk()->assertJsonCount(DiscoveryRanking::DEFAULTS['initial'], 'profiles')
            ->assertJsonPath('profiles.0.id', $best->id)
            ->assertJsonPath('profiles.0.compatibility', 100)
            ->assertJsonPath('profiles.0.availableToCall', true)
            ->assertJsonPath('profiles.1.id', $online->id);
        $shown = array_column($first->json('profiles'), 'id');
        $remaining = $offline->whereNotIn('id', $shown)->values();
        $remaining[0]->update(['status' => 'suspended']);
        $remaining[1]->update(['last_seen_at' => now()]);

        $second = $this->getJson($endpoint.'&cursor='.$first->json('nextCursor'))
            ->assertOk()->assertJsonCount($remaining->count() - 1, 'profiles')->assertJsonPath('nextCursor', null);
        $this->assertEqualsCanonicalizing($remaining->skip(1)->pluck('id')->all(), array_column($second->json('profiles'), 'id'));
        $this->assertNotContains($hidden->id, $shown);
        $this->assertNotContains($blocked->id, $shown);
        $this->getJson('/api/discover?paginate=1&filter=real')->assertOk()->assertJsonCount(1, 'profiles')
            ->assertJsonPath('profiles.0.id', $best->id);

        $this->getJson('/api/discover?paginate=1&presence='.$best->id.','.$hidden->id)
            ->assertOk()->assertJsonCount(1, 'presence')->assertJsonPath('presence.0.online', true);
        AppSetting::putMany(['discovery_ranking' => json_encode(['initial' => 1, 'fallback' => false])]);
        $this->getJson($endpoint)->assertOk()->assertJsonCount(1, 'profiles')
            ->assertJsonPath('nextCursor', null);
    }
}
