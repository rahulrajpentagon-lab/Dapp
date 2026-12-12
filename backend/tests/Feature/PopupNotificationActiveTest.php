<?php

namespace Tests\Feature;

use App\Models\PopupNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PopupNotificationActiveTest extends TestCase
{
    use RefreshDatabase;

    private function member(array $attributes = []): User
    {
        $user = User::factory()->create();
        $user->forceFill(array_merge(['gender' => 'Man', 'coins' => 0, 'status' => 'active', 'registration_complete' => true, 'dob' => '1990-01-01'], $attributes))->save();

        return $user;
    }

    private function popup(array $attributes = []): PopupNotification
    {
        return PopupNotification::create(array_merge([
            'title' => 'Hello',
            'body' => 'Body',
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addDay(),
            'audience' => 'all',
            'is_active' => true,
            'frequency' => 'every_open',
        ], $attributes));
    }

    public function test_active_returns_highest_priority_popup_with_full_payload(): void
    {
        $low = $this->popup(['title' => 'Low', 'priority' => 1]);
        $high = $this->popup([
            'title' => 'High',
            'priority' => 10,
            'popup_type' => 'promotional',
            'image_url' => 'https://example.com/promo.png',
            'buttons' => [['text' => 'Open', 'style' => 'primary', 'action' => 'route', 'route' => 'TalkPay']],
            'design' => ['displayStyle' => 'center', 'mandatory' => false],
        ]);
        $this->popup(['title' => 'Newest but lowest', 'priority' => 0]);

        Sanctum::actingAs($this->member());

        $response = $this->getJson('/api/popups/active')->assertOk();

        $response->assertJsonPath('notification.id', $high->id)
            ->assertJsonPath('notification.type', 'promotional')
            ->assertJsonPath('notification.imageUrl', 'https://example.com/promo.png')
            ->assertJsonPath('notification.buttons.0.route', 'TalkPay')
            ->assertJsonPath('notification.design.displayStyle', 'center')
            ->assertJsonCount(1, 'notifications');
        $this->assertNotSame($low->id, $response->json('notification.id'));
    }

    public function test_targeting_skips_popups_that_do_not_match_the_member(): void
    {
        $this->popup([
            'title' => 'Rich only',
            'priority' => 5,
            'targeting' => ['walletMin' => 500],
        ]);
        $this->popup([
            'title' => 'Verified only',
            'priority' => 4,
            'targeting' => ['verified' => true],
        ]);
        $this->popup([
            'title' => 'India only',
            'priority' => 3,
            'targeting' => ['countries' => ['Canada']],
        ]);
        $fallback = $this->popup(['title' => 'Everyone', 'priority' => 0]);

        Sanctum::actingAs($this->member(['coins' => 10, 'verified' => false, 'country' => 'India']));

        $this->getJson('/api/popups/active')
            ->assertOk()
            ->assertJsonPath('notification.id', $fallback->id);
    }

    public function test_targeting_matches_wallet_verified_and_platform(): void
    {
        $match = $this->popup([
            'title' => 'Android wallet',
            'priority' => 5,
            'targeting' => ['walletMax' => 50, 'verified' => true, 'platforms' => ['android']],
        ]);

        Sanctum::actingAs($this->member(['coins' => 20, 'verified' => true]));

        $this->getJson('/api/popups/active?platform=android')
            ->assertOk()
            ->assertJsonPath('notification.id', $match->id);

        $this->getJson('/api/popups/active?platform=web')
            ->assertOk()
            ->assertJsonPath('notification', null);
    }

    public function test_draft_and_expired_popups_are_never_served(): void
    {
        $this->popup(['status' => 'draft', 'priority' => 9]);
        $this->popup(['starts_at' => now()->subDays(3), 'ends_at' => now()->subDay(), 'priority' => 8]);
        $this->popup(['is_active' => false, 'priority' => 7]);

        Sanctum::actingAs($this->member());

        $this->getJson('/api/popups/active')->assertOk()->assertJsonPath('notification', null);
    }

    public function test_app_update_popup_hides_once_the_app_is_new_enough(): void
    {
        $update = $this->popup([
            'popup_type' => 'app_update',
            'latest_version' => '1.0.80',
            'min_version' => '1.0.60',
            'android_url' => 'https://play.google.com/store/apps/details?id=com.ixoya.mobile',
            'release_notes' => 'Faster calls',
        ]);

        Sanctum::actingAs($this->member());

        $this->getJson('/api/popups/active?platform=android&appVersion=1.0.71')
            ->assertOk()
            ->assertJsonPath('notification.id', $update->id)
            ->assertJsonPath('notification.latestVersion', '1.0.80')
            ->assertJsonPath('notification.mandatory', false);

        $this->getJson('/api/popups/active?platform=android&appVersion=1.0.50')
            ->assertOk()
            ->assertJsonPath('notification.mandatory', true);

        $this->getJson('/api/popups/active?platform=android&appVersion=1.0.80')
            ->assertOk()
            ->assertJsonPath('notification', null);
    }

    public function test_frequency_rules_are_enforced_after_dismissal(): void
    {
        $once = $this->popup(['frequency' => 'once', 'priority' => 3]);
        $untilAction = $this->popup(['frequency' => 'until_action', 'priority' => 2]);
        $afterHours = $this->popup(['frequency' => 'after_hours', 'frequency_value' => 6, 'priority' => 1]);

        Sanctum::actingAs($this->member());

        $this->getJson('/api/popups/active')->assertJsonPath('notification.id', $once->id);
        $this->postJson("/api/popups/{$once->id}/dismiss")->assertOk();

        $this->getJson('/api/popups/active')->assertJsonPath('notification.id', $untilAction->id);
        $this->postJson("/api/popups/{$untilAction->id}/dismiss")->assertOk();
        $this->getJson('/api/popups/active')->assertJsonPath('notification.id', $untilAction->id);

        $this->postJson("/api/popups/{$untilAction->id}/click")->assertOk();
        $this->getJson('/api/popups/active')->assertJsonPath('notification.id', $afterHours->id);

        $this->postJson("/api/popups/{$afterHours->id}/dismiss")->assertOk();
        $this->getJson('/api/popups/active')->assertJsonPath('notification', null);
    }

    public function test_click_endpoint_increments_clicks_count(): void
    {
        $popup = $this->popup();

        Sanctum::actingAs($this->member());

        $this->postJson("/api/popups/{$popup->id}/click")->assertOk()->assertJsonPath('clicksCount', 1);
        $this->postJson("/api/popups/{$popup->id}/click")->assertOk()->assertJsonPath('clicksCount', 2);

        $this->assertSame(2, $popup->fresh()->clicks_count);
    }

    public function test_admin_can_create_and_update_a_rich_popup(): void
    {
        config(['app.admin_key' => 'popup-test-key']);
        $headers = ['X-Admin-Key' => 'popup-test-key'];

        $created = $this->postJson('/api/admin/popups', [
            'name' => 'December update',
            'popupType' => 'app_update',
            'title' => 'Update available',
            'body' => 'Please update.',
            'startsAt' => now()->subMinute()->toIso8601String(),
            'endsAt' => now()->addDay()->toIso8601String(),
            'audience' => 'all',
            'frequency' => 'after_hours',
            'frequencyValue' => 12,
            'priority' => 7,
            'latestVersion' => '1.1.0',
            'minVersion' => '1.0.70',
            'androidUrl' => 'https://play.google.com/store/apps/details?id=com.ixoya.mobile',
            'buttons' => [
                ['text' => 'Update now', 'style' => 'primary', 'action' => 'update'],
                ['text' => 'Later', 'style' => 'link', 'action' => 'later'],
            ],
            'design' => ['displayStyle' => 'center', 'size' => 'large', 'mandatory' => true, 'bgColor' => '#201018'],
            'targeting' => ['platforms' => ['android'], 'userType' => 'existing', 'walletMin' => 5, 'countries' => ['India', ' ']],
        ], $headers)->assertCreated();

        $created->assertJsonPath('notification.popupType', 'app_update')
            ->assertJsonPath('notification.status', 'active')
            ->assertJsonPath('notification.design.mandatory', true)
            ->assertJsonPath('notification.targeting.countries', ['India'])
            ->assertJsonPath('notification.frequencyValue', 12)
            ->assertJsonCount(2, 'notification.buttons');

        $id = $created->json('notification.id');

        $this->putJson("/api/admin/popups/{$id}", ['status' => 'draft'], $headers)
            ->assertOk()
            ->assertJsonPath('notification.status', 'draft');

        $this->postJson('/api/admin/popups', [
            'title' => 'Too many buttons',
            'body' => 'x',
            'startsAt' => now()->toIso8601String(),
            'endsAt' => now()->addDay()->toIso8601String(),
            'audience' => 'all',
            'buttons' => array_fill(0, 4, ['text' => 'A', 'action' => 'close']),
        ], $headers)->assertUnprocessable()->assertJsonValidationErrors('buttons');

        $this->postJson('/api/admin/popups', [
            'title' => 'Bad update',
            'body' => 'x',
            'popupType' => 'app_update',
            'startsAt' => now()->toIso8601String(),
            'endsAt' => now()->addDay()->toIso8601String(),
            'audience' => 'all',
        ], $headers)->assertUnprocessable()->assertJsonValidationErrors('latestVersion');
    }

    public function test_click_is_forbidden_for_members_outside_the_audience(): void
    {
        $popup = $this->popup(['audience' => 'female']);

        Sanctum::actingAs($this->member(['gender' => 'Man']));

        $this->postJson("/api/popups/{$popup->id}/click")->assertForbidden();
        $this->assertSame(0, $popup->fresh()->clicks_count);
    }
}
