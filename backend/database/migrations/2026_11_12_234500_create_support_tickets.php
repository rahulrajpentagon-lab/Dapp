<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('support_tickets')) {
            Schema::create('support_tickets', function (Blueprint $table) {
                $table->id();
                $table->string('reference', 24)->unique();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->string('contact_email', 190);
                $table->string('subject', 160);
                $table->text('description');
                $table->string('fingerprint', 64);
                $table->string('status', 32)->default('open');
                $table->text('last_admin_response')->nullable();
                $table->timestamps();
                $table->index(['user_id', 'created_at']);
                $table->index(['status', 'updated_at']);
                $table->index(['user_id', 'fingerprint', 'created_at']);
            });
        }

        if (! Schema::hasTable('support_ticket_replies')) {
            Schema::create('support_ticket_replies', function (Blueprint $table) {
                $table->id();
                $table->foreignId('support_ticket_id')->constrained('support_tickets')->cascadeOnDelete();
                $table->string('author_type', 16); // user | admin | system
                $table->foreignId('author_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->text('body')->nullable();
                $table->string('status_from', 32)->nullable();
                $table->string('status_to', 32)->nullable();
                $table->timestamp('created_at')->useCurrent();
                $table->index(['support_ticket_id', 'id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('support_ticket_replies');
        Schema::dropIfExists('support_tickets');
    }
};
