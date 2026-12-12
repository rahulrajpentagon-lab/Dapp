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
            if (! Schema::hasColumn('users', 'coins')) {
                $table->decimal('coins', 12, 2)->default(0)->after('talk_plan');
            }
        });

        Schema::create('app_settings', function (Blueprint $table) {
            $table->string('key', 64)->primary();
            $table->text('value')->nullable();
            $table->timestamps();
        });

        Schema::create('coin_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('type', 32); // purchase | message | audio | video_mask | video_open | adjust
            $table->decimal('amount', 12, 2); // positive credit, negative debit
            $table->decimal('balance_after', 12, 2)->default(0);
            $table->string('reference_type', 40)->nullable();
            $table->unsignedBigInteger('reference_id')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'type']);
        });

        $defaults = [
            'coin_pack_coins' => '100',
            'coin_pack_price_inr' => '10',
            'message_coins' => '10',
            'audio_coins_per_min' => '100',
            'video_mask_coins_per_min' => '200',
            'video_open_coins_per_min' => '300',
        ];

        $now = now();
        foreach ($defaults as $key => $value) {
            DB::table('app_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => $value, 'created_at' => $now, 'updated_at' => $now]
            );
        }

        // Seed starter coins for existing male members so chat/calls work after upgrade.
        DB::table('users')
            ->where('gender', 'Man')
            ->where('coins', 0)
            ->update(['coins' => 100]);
    }

    public function down(): void
    {
        Schema::dropIfExists('coin_transactions');
        Schema::dropIfExists('app_settings');
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'coins')) {
                $table->dropColumn('coins');
            }
        });
    }
};
