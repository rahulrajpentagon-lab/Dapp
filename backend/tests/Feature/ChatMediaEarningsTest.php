<?php

namespace Tests\Feature;

use App\Models\CoinTransaction;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\TalkUsage;
use App\Models\User;
use App\Support\CoinBilling;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChatMediaEarningsTest extends TestCase
{
    use RefreshDatabase;

    public function test_today_earnings_count_image_and_voice_after_message_rows_are_purged(): void
    {
        $woman = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $man = User::factory()->create([
            'gender' => 'Man',
            'status' => 'active',
            'registration_complete' => true,
            'coins' => 500,
        ]);
        $conversation = Conversation::create([
            'user_one_id' => $man->id,
            'user_two_id' => $woman->id,
        ]);

        $image = CoinBilling::chargeMessageImage($man, null, $woman->id, $conversation->id);
        $voice = CoinBilling::chargeMessageVoice($man, null, $woman->id, $conversation->id);
        $this->assertNotNull($image);
        $this->assertNotNull($voice);
        $this->assertSame($woman->id, (int) ($image->meta['earnerId'] ?? 0));
        $this->assertLessThan(0, (float) $image->amount);
        $this->assertDatabaseCount('coin_transactions', 2);

        // Simulate privacy purge: media rows are gone, only the wallet charge remains.
        $this->assertDatabaseCount('messages', 0);

        TalkUsage::create([
            'user_id' => $man->id,
            'peer_id' => $woman->id,
            'kind' => 'chat',
            'conversation_id' => $conversation->id,
            'status' => 'active',
            'messages_sent' => 2,
            'started_at' => now(),
            'meta' => [
                'coinsSpent' => abs((float) $image->amount) + abs((float) $voice->amount),
            ],
        ]);

        $rpc = (float) CoinBilling::rates()['rupeesPerCoin'];
        $expectedWoman = CoinBilling::splitGross(
            (abs((float) $image->amount) + abs((float) $voice->amount)) * $rpc
        )['woman'];

        $this->assertEqualsWithDelta(
            $expectedWoman,
            CoinBilling::todayEarningsInr($woman),
            0.01
        );

        $ledger = CoinBilling::womanEarningsLedger($woman);
        $this->assertEqualsWithDelta($expectedWoman, $ledger['total'], 0.01);
        $this->assertEqualsWithDelta(
            CoinBilling::splitGross(
                (abs((float) $image->amount) + abs((float) $voice->amount)) * $rpc
            )['admin'],
            $ledger['adminCommissionTotal'],
            0.01
        );
    }

    public function test_today_earnings_still_count_live_media_messages_without_earner_meta(): void
    {
        $woman = User::factory()->create([
            'gender' => 'Woman',
            'status' => 'active',
            'registration_complete' => true,
        ]);
        $man = User::factory()->create([
            'gender' => 'Man',
            'status' => 'active',
            'registration_complete' => true,
            'coins' => 500,
        ]);
        $conversation = Conversation::create([
            'user_one_id' => $man->id,
            'user_two_id' => $woman->id,
        ]);
        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $man->id,
            'type' => 'image',
            'body' => '',
            'is_read' => false,
        ]);

        CoinTransaction::create([
            'user_id' => $man->id,
            'type' => 'message_image',
            'amount' => -30,
            'balance_after' => 470,
            'reference_type' => 'message',
            'reference_id' => $message->id,
            'meta' => ['label' => 'legacy image charge'],
        ]);

        $rpc = (float) CoinBilling::rates()['rupeesPerCoin'];
        $expected = CoinBilling::splitGross(30 * $rpc)['woman'];

        $this->assertEqualsWithDelta($expected, CoinBilling::todayEarningsInr($woman), 0.01);
    }
}
