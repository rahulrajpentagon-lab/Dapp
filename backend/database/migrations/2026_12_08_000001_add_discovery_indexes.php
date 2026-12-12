<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $table) =>
            $table->index(['registration_complete', 'status', 'gender', 'dob'], 'users_discovery_eligibility'));
        Schema::table('messages', fn (Blueprint $table) =>
            $table->index(['conversation_id', 'sender_id'], 'messages_discovery_replies'));
        Schema::table('blocks', fn (Blueprint $table) =>
            $table->index(['blocked_user_id', 'user_id'], 'blocks_discovery_reverse'));
    }

    public function down(): void
    {
        Schema::table('blocks', fn (Blueprint $table) => $table->dropIndex('blocks_discovery_reverse'));
        Schema::table('messages', fn (Blueprint $table) => $table->dropIndex('messages_discovery_replies'));
        Schema::table('users', fn (Blueprint $table) => $table->dropIndex('users_discovery_eligibility'));
    }
};
