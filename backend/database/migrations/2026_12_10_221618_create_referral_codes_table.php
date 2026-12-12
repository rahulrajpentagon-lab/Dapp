<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('referral_codes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('code', 16)->unique();
            $table->string('share_path')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        $now = now();
        foreach ([
            'referral_program_enabled' => '1',
            'referral_required_earnings_inr' => '200',
            'referral_reward_inr' => '20',
            'referral_require_gender_verification' => '1',
            'referral_auto_approve' => '1',
            'referral_max_per_user' => '0',
            'referral_validity_days' => '0',
        ] as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'created_at' => $now, 'updated_at' => $now]
            );
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('referral_codes');

        DB::table('app_settings')->whereIn('key', [
            'referral_program_enabled',
            'referral_required_earnings_inr',
            'referral_reward_inr',
            'referral_require_gender_verification',
            'referral_auto_approve',
            'referral_max_per_user',
            'referral_validity_days',
        ])->delete();
    }
};
