<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reports', function (Blueprint $table) {
            $table->string('priority', 12)->default('normal');
            $table->string('status', 24)->default('new');
            $table->unsignedBigInteger('message_id')->nullable();
            $table->index(['priority', 'status', 'id']);
        });

        Schema::create('report_audit_events', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('report_id')->index();
            $table->string('actor', 254);
            $table->string('action', 32);
            $table->text('metadata');
            $table->timestamp('created_at');
        });

        DB::table('reports')->where('reason', 'child_safety')->update(['priority' => 'urgent']);
    }

    public function down(): void
    {
        Schema::dropIfExists('report_audit_events');
        Schema::table('reports', function (Blueprint $table) {
            $table->dropIndex(['priority', 'status', 'id']);
            $table->dropColumn(['priority', 'status', 'message_id']);
        });
    }
};
