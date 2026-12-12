<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('payout_verified_at')->nullable();
            $table->boolean('payout_reverification_required')->default(false);
        });

        DB::table('users')->whereIn('id', DB::table('withdrawal_requests')
            ->whereNotNull('verification_video_path')->whereIn('status', ['approved', 'processing', 'paid'])
            ->select('user_id'))->update(['payout_verified_at' => now()]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['payout_verified_at', 'payout_reverification_required']);
        });
    }
};
