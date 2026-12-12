<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('referrals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('referrer_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('referred_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->string('code', 16)->index();
            $table->string('status', 32)->default('registered')->index();
            $table->decimal('eligible_earnings_inr', 12, 2)->default(0);
            $table->decimal('required_earnings_inr', 12, 2)->default(200);
            $table->decimal('reward_amount_inr', 10, 2)->default(20);
            $table->foreignId('coin_transaction_id')->nullable()->unique()
                ->constrained('coin_transactions')->nullOnDelete();
            $table->string('reward_transaction_ref')->nullable()->unique();
            $table->timestamp('registered_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('target_achieved_at')->nullable();
            $table->timestamp('qualified_at')->nullable();
            $table->timestamp('rewarded_at')->nullable();
            $table->timestamp('rejected_at')->nullable();
            $table->string('reviewed_by')->nullable();
            $table->string('admin_remarks', 500)->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['referrer_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('referrals');
    }
};
