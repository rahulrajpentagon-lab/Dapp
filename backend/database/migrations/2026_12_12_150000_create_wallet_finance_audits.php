<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wallet_finance_audits', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('admin_account_id')->nullable();
            $table->string('actor_email');
            $table->string('action', 32);
            $table->unsignedBigInteger('user_id')->nullable();
            $table->unsignedBigInteger('payment_id')->nullable();
            $table->uuid('request_id')->nullable()->unique();
            $table->string('reason', 500);
            $table->json('before')->nullable();
            $table->json('after')->nullable();
            $table->timestamp('created_at');
            $table->index(['payment_id', 'action', 'id']);
            $table->index(['user_id', 'id']);
        });
        Schema::create('wallet_razorpay_captures', function (Blueprint $table) {
            $table->string('gateway_payment_id', 120)->primary();
            $table->unsignedBigInteger('talk_payment_id')->unique();
            $table->timestamp('created_at');
        });
        Schema::table('talk_payments', function (Blueprint $table) {
            $table->index(['demo', 'currency', 'created_at', 'id'], 'finance_payment_period');
            $table->index(['user_id', 'status', 'created_at'], 'finance_payment_member');
        });
        Schema::table('coin_transactions', function (Blueprint $table) {
            $table->index(['created_at', 'id'], 'finance_wallet_period');
            $table->index(['user_id', 'created_at', 'id'], 'finance_wallet_member');
        });
    }

    public function down(): void
    {
        Schema::table('coin_transactions', function (Blueprint $table) {
            $table->dropIndex('finance_wallet_period');
            $table->dropIndex('finance_wallet_member');
        });
        Schema::table('talk_payments', function (Blueprint $table) {
            $table->dropIndex('finance_payment_period');
            $table->dropIndex('finance_payment_member');
        });
        Schema::dropIfExists('wallet_finance_audits');
        Schema::dropIfExists('wallet_razorpay_captures');
    }
};
