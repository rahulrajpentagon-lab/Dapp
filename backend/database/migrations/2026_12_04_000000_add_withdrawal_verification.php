<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('withdrawal_requests', function (Blueprint $table) {
            $table->string('verification_video_path')->nullable();
            $table->json('verification_digits')->nullable();
            $table->uuid('verification_challenge')->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('withdrawal_requests', function (Blueprint $table) {
            $table->dropUnique(['verification_challenge']);
            $table->dropColumn(['verification_video_path', 'verification_digits', 'verification_challenge']);
        });
    }
};
