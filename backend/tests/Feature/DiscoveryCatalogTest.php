<?php

namespace Tests\Feature;

use App\Models\AppSetting;
use App\Models\TalkUsage;
use App\Models\User;
use App\Support\DiscoveryCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DiscoveryCatalogTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_assign_member_groups_to_builtin_tabs_for_both_clients(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $endpoint = '/api/admin/discovery-catalog';
        $catalog = $this->getJson($endpoint, $admin)->assertOk()->json('catalog');
        $premium = array_search('premium', array_column($catalog['tabs'], 'key'), true);
        $viewer = User::factory()->create([
            'gender' => 'Man', 'status' => 'active', 'registration_complete' => true, 'languages' => ['Hindi'],
        ]);
        $base = [
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'dob' => now()->subYears(25)->toDateString(), 'languages' => ['Hindi'],
        ];
        $rated = User::factory()->create([
            'rating_avg' => 5, 'verified' => true, 'last_seen_at' => null, 'marital_status' => 'Single',
        ] + $base);
        $earning = User::factory()->create([
            'rating_avg' => 4, 'verified' => false, 'last_seen_at' => now(), 'marital_status' => 'Married',
        ] + $base);

        foreach ([[$rated, 1], [$earning, 10]] as [$peer, $messages]) {
            TalkUsage::create([
                'user_id' => $viewer->id, 'peer_id' => $peer->id, 'kind' => 'chat',
                'status' => 'ended', 'started_at' => now(), 'messages_sent' => $messages,
            ]);
        }
        Sanctum::actingAs($viewer);
        foreach ([
            'premium' => [$earning->id],
            'five_star' => [$rated->id],
            'verified' => [$rated->id],
            'online' => [$earning->id],
            'single' => [$rated->id],
            'married' => [$earning->id],
            'top_earning' => [$earning->id, $rated->id],
        ] as $group => $expected) {
            $catalog['tabs'][$premium]['group'] = $group;
            $this->putJson($endpoint, $catalog, $admin)->assertOk()->assertJsonPath("catalog.tabs.$premium.group", $group);
            foreach (['', '&paginate=1'] as $pagination) {
                $rows = $this->getJson('/api/discover?filter=premium'.$pagination)->assertOk()->json('profiles');
                $this->assertSame($expected, array_column($rows, 'id'));
                $this->assertArrayNotHasKey('earnings', $rows[0]);
            }
        }

        $catalog['tabs'][$premium]['group'] = 'unknown';
        $this->putJson($endpoint, $catalog, $admin)->assertUnprocessable()->assertJsonValidationErrors("tabs.$premium.group");
    }

    public function test_old_catalog_settings_cannot_expose_the_retired_interest_or_tabs(): void
    {
        $legacy = DiscoveryCatalog::defaults();
        $legacy['interests'][] = ['key' => 'Real Meet', 'label' => 'In person'];
        $legacy['tabs'][] = ['key' => 'real_meet', 'label' => 'In person', 'interest' => 'Real Meet'];
        $legacy['tabs'][] = ['key' => 'custom_old', 'label' => 'Other label', 'interest' => 'Real Meet'];
        AppSetting::putMany(['discovery_catalog' => json_encode($legacy, JSON_THROW_ON_ERROR)]);

        $this->getJson('/api/register/meta')->assertOk()->assertJsonMissingPath('interestLabels.Real Meet');
        $current = DiscoveryCatalog::current();
        $this->assertNotContains('Real Meet', array_column($current['interests'], 'key'));
        $this->assertNotContains('real_meet', array_column($current['tabs'], 'key'));
        $this->assertNotContains('custom_old', array_column($current['tabs'], 'key'));
    }

    public function test_admin_can_add_and_rename_options_without_changing_saved_interests(): void
    {
        config(['app.admin_key' => 'test-admin-key']);
        $admin = ['X-Admin-Key' => 'test-admin-key'];
        $endpoint = '/api/admin/discovery-catalog';
        $catalog = $this->getJson($endpoint, $admin)->assertOk()->json('catalog');
        $catalog['interests'][0]['label'] = 'Explore places';
        $catalog['interests'][] = ['key' => 'Cycling', 'label' => 'Cycling'];
        $catalog['sorts'][0]['label'] = 'Language match';
        $catalog['sorts'][] = ['key' => 'custom_nearby', 'label' => 'Closest members', 'strategy' => 'nearest'];
        $catalog['tabs'][2]['label'] = 'Active now';
        $catalog['tabs'][] = ['key' => 'custom_cycling', 'label' => 'Cyclists', 'interest' => 'Cycling'];

        $this->putJson($endpoint, $catalog)->assertUnauthorized();
        $retired = $catalog;
        $retired['interests'][] = ['key' => 'Real Meet', 'label' => 'Real Meet'];
        $this->putJson($endpoint, $retired, $admin)->assertUnprocessable()->assertJsonValidationErrors('interests');
        $bad = $catalog;
        $bad['tabs'][array_key_last($bad['tabs'])]['interest'] = 'Unknown interest';
        $this->putJson($endpoint, $bad, $admin)->assertUnprocessable();
        $this->putJson($endpoint, $catalog, $admin)->assertOk();
        $meta = $this->getJson('/api/register/meta')->assertOk()
            ->assertJsonPath('interestLabels.Travel', 'Explore places')
            ->assertJsonMissingPath('interestLabels.Real Meet');
        $this->assertContains('Cycling', $meta->json('interests'));
        $this->assertContains('Real Direct', $meta->json('interests'));

        $viewer = User::factory()->create([
            'gender' => 'Man', 'status' => 'active', 'registration_complete' => true, 'languages' => ['Hindi'],
        ]);
        $base = [
            'gender' => 'Woman', 'status' => 'active', 'registration_complete' => true,
            'dob' => now()->subYears(25)->toDateString(), 'languages' => ['Hindi'],
        ];
        $far = User::factory()->create(['interests' => ['Real Meet', 'Cycling'], 'distance_km' => 40] + $base);
        $near = User::factory()->create(['interests' => ['Cycling'], 'distance_km' => 10] + $base);
        User::factory()->create(['interests' => ['Real Meet'], 'distance_km' => 1] + $base);
        Sanctum::actingAs($viewer);

        $this->getJson('/api/discover?filter=custom_cycling&sort=custom_nearby')
            ->assertOk()->assertJsonCount(2, 'profiles')
            ->assertJsonPath('profiles.0.id', $near->id)
            ->assertJsonPath('profiles.1.id', $far->id)
            ->assertJsonPath('listing.tabs.2.label', 'Active now')
            ->assertJsonPath('listing.sorts.0.label', 'Language match');
        $this->getJson('/api/discover?filter=real_meet')->assertOk()->assertJsonCount(0, 'profiles');
        $this->getJson('/api/profile/'.$far->id)
            ->assertOk()->assertJsonPath('profile.interests.0', 'Cycling')
            ->assertJsonMissingPath('profile.interestLabels.Real Meet');
    }
}
