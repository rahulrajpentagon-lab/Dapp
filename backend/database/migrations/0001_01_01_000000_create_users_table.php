<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name')->nullable();
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password')->nullable();
            $table->string('phone_code', 8)->nullable();
            $table->string('phone', 20)->nullable();
            $table->date('dob')->nullable();
            $table->enum('gender', ['Woman', 'Man'])->nullable();
            $table->boolean('earning_joined')->default(false);
            $table->string('legal_name')->nullable();
            $table->string('bank_name')->nullable();
            $table->string('account_number')->nullable();
            $table->string('ifsc')->nullable();
            $table->string('display_name')->nullable();
            $table->string('country')->nullable();
            $table->string('state')->nullable();
            $table->string('district')->nullable();
            $table->string('city')->nullable();
            $table->json('languages')->nullable();
            $table->string('education')->nullable();
            $table->string('occupation')->nullable();
            $table->string('marital_status')->nullable();
            $table->string('job')->nullable();
            $table->text('bio')->nullable();
            $table->json('interests')->nullable();
            $table->unsignedTinyInteger('age_min')->default(24);
            $table->unsignedTinyInteger('age_max')->default(36);
            $table->unsignedSmallInteger('distance')->default(50);
            $table->json('pref_languages')->nullable();
            $table->string('pref_education')->nullable();
            $table->string('pref_marital')->nullable();
            $table->string('connection_type')->nullable();
            $table->boolean('chat_enabled')->default(false);
            $table->boolean('voice_enabled')->default(false);
            $table->boolean('video_enabled')->default(false);
            $table->string('video_style')->nullable();
            $table->json('photos')->nullable();
            $table->string('selfie_status')->default('Not started');
            $table->boolean('mask_on')->default(true);
            $table->boolean('terms_accepted')->default(false);
            $table->boolean('verified')->default(false);
            $table->boolean('online')->default(false);
            $table->unsignedTinyInteger('compatibility')->default(80);
            $table->string('why')->nullable();
            $table->string('last_active')->nullable();
            $table->unsignedInteger('distance_km')->nullable();
            $table->string('talk_plan')->nullable();
            $table->boolean('registration_complete')->default(false);
            $table->boolean('is_demo')->default(false);
            $table->enum('status', ['active', 'deactivated', 'suspended'])->default('active');
            $table->json('settings')->nullable();
            $table->json('rates')->nullable();
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('users');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('sessions');
    }
};
