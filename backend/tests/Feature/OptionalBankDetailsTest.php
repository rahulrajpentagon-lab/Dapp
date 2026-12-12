<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OptionalBankDetailsTest extends TestCase
{
    use RefreshDatabase;

    public function test_editing_a_profile_without_sending_bank_fields(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $savedBank = [
            'legal_name' => 'Account Holder',
            'bank_name' => 'Example Bank',
            'account_number' => '123456789',
            'ifsc' => 'ABCD0123456',
            'bank_phone' => '+919876543210',
        ];

        foreach ([[], $savedBank] as $bankDetails) {
            $user = User::factory()->create($bankDetails + [
                'gender' => 'Woman', 'registration_complete' => true, 'status' => 'active',
            ]);
            Sanctum::actingAs($user->fresh());

            $this->postJson('/api/register/complete', [
                'gender' => 'Woman',
                'termsAccepted' => true,
                'languages' => ['Malayalam'],
                'displayName' => 'Updated profile',
                'earningJoined' => true,
            ])->assertOk()->assertJsonPath('user.name', 'Updated profile');

            $this->assertDatabaseHas('users', $bankDetails + [
                'id' => $user->id,
                'account_number' => null,
            ]);
        }
    }
}
