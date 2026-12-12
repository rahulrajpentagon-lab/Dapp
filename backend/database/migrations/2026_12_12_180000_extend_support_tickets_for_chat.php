<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('support_tickets', function (Blueprint $table) {
            $table->unsignedBigInteger('chat_user_key')->nullable()->unique();
            $table->string('category', 40)->nullable();
            $table->string('priority', 12)->default('normal');
            $table->string('assigned_admin', 190)->nullable();
            $table->unsignedBigInteger('user_read_reply_id')->default(0);
            $table->unsignedBigInteger('admin_read_reply_id')->default(0);
            $table->unsignedInteger('unread_user')->default(0);
            $table->unsignedInteger('unread_admin')->default(0);
            $table->timestamp('last_message_at')->nullable();
            $table->timestamp('first_request_at')->nullable();
            $table->timestamp('first_response_at')->nullable();
            $table->timestamp('waiting_since')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->string('last_message_preview', 160)->nullable();
            $table->index(['last_message_at', 'id'], 'support_chat_activity');
            $table->index(['status', 'waiting_since'], 'support_chat_inactivity');
        });
        Schema::table('support_ticket_replies', function (Blueprint $table) {
            $table->boolean('internal')->default(false);
            $table->string('admin_actor', 190)->nullable();
            $table->uuid('request_id')->nullable();
            $table->string('attachment_path')->nullable();
            $table->string('attachment_mime', 80)->nullable();
            $table->string('attachment_kind', 12)->nullable();
            $table->unique(['support_ticket_id', 'request_id'], 'support_chat_message_request');
        });
    }

    public function down(): void
    {
        Schema::table('support_ticket_replies', function (Blueprint $table) {
            $table->dropUnique('support_chat_message_request');
            $table->dropColumn(['internal', 'admin_actor', 'request_id', 'attachment_path', 'attachment_mime', 'attachment_kind']);
        });
        Schema::table('support_tickets', function (Blueprint $table) {
            $table->dropUnique(['chat_user_key']);
            $table->dropIndex('support_chat_activity');
            $table->dropIndex('support_chat_inactivity');
            $table->dropColumn(['chat_user_key', 'category', 'priority', 'assigned_admin', 'user_read_reply_id', 'admin_read_reply_id',
                'unread_user', 'unread_admin', 'last_message_at', 'first_request_at', 'first_response_at', 'waiting_since', 'resolved_at', 'last_message_preview']);
        });
    }
};
