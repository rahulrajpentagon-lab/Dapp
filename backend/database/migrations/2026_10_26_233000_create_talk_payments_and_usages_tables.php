<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('talk_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('plan_key', 32);
            $table->unsignedInteger('amount')->default(0);
            $table->string('currency', 8)->default('INR');
            $table->boolean('demo')->default(true);
            $table->string('status', 24)->default('paid');
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'plan_key']);
        });

        Schema::create('talk_usages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('peer_id')->constrained('users')->cascadeOnDelete();
            $table->string('kind', 16); // chat | audio | video
            $table->foreignId('conversation_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('call_session_id')->nullable()->constrained('call_sessions')->nullOnDelete();
            $table->foreignId('talk_payment_id')->nullable()->constrained('talk_payments')->nullOnDelete();
            $table->string('plan_key', 32)->nullable();
            $table->string('status', 24)->default('active'); // active | ended | missed
            $table->timestamp('started_at')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->unsignedInteger('duration_seconds')->default(0);
            $table->unsignedInteger('message_count')->default(0);
            $table->unsignedInteger('messages_sent')->default(0);
            $table->unsignedInteger('messages_received')->default(0);
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'kind', 'status']);
            $table->index(['conversation_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('talk_usages');
        Schema::dropIfExists('talk_payments');
    }
};
