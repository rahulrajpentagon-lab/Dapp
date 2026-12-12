<?php

namespace Tests\Feature;

use App\Models\TalkUsage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EarningsDayActivityTest extends TestCase
{
    use RefreshDatabase;

    public function test_day_activity_returns_recent_rows_then_more_with_cursor(): void
    {
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $sender = User::factory()->create(['gender' => 'Man']);
        $today = now('Asia/Kolkata')->toDateString();

        $ids = [];
        for ($i = 0; $i < 18; $i++) {
            $ids[] = TalkUsage::create([
                'user_id' => $sender->id,
                'peer_id' => $member->id,
                'kind' => 'chat',
                'status' => 'ended',
                'messages_sent' => 2,
                'started_at' => now('Asia/Kolkata')->subMinutes($i),
                'ended_at' => now('Asia/Kolkata')->subMinutes($i),
            ])->id;
        }
        $ids = array_reverse($ids);

        Sanctum::actingAs($member);
        $url = '/api/earnings/activity?date='.$today;
        $first = $this->getJson($url)->assertOk()->assertJsonCount(15, 'items');
        $this->assertNotNull($first->json('nextCursor'));
        $this->assertSame(
            array_map(fn ($id) => 'usage-'.$id, array_slice($ids, 0, 15)),
            $first->json('items.*.id'),
        );

        $second = $this->getJson($url.'&cursor='.$first->json('nextCursor'))->assertOk();
        $this->assertSame(
            array_map(fn ($id) => 'usage-'.$id, array_slice($ids, 15)),
            $second->json('items.*.id'),
        );
        $this->assertNull($second->json('nextCursor'));
    }

    public function test_earnings_show_keeps_day_payload_light(): void
    {
        $member = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $sender = User::factory()->create(['gender' => 'Man']);
        for ($i = 0; $i < 12; $i++) {
            TalkUsage::create([
                'user_id' => $sender->id,
                'peer_id' => $member->id,
                'kind' => 'chat',
                'status' => 'ended',
                'messages_sent' => 2,
                'started_at' => now('Asia/Kolkata')->subMinutes($i),
                'ended_at' => now('Asia/Kolkata')->subMinutes($i),
            ]);
        }

        Sanctum::actingAs($member);
        $res = $this->getJson('/api/earnings')->assertOk();
        $this->assertSame([], $res->json('withdrawals'));
        $this->assertSame([], $res->json('activity'));
        $today = collect($res->json('days'))->firstWhere('label', 'Today');
        $this->assertNotNull($today);
        $this->assertLessThanOrEqual(8, count($today['items']));
        $this->assertTrue($today['hasMoreItems']);
    }
}
