<?php

use App\Models\AppSetting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('call_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('call_sessions', 'video_style')) {
                $table->string('video_style', 16)->nullable()->after('kind');
            }
            if (! Schema::hasColumn('call_sessions', 'rate_per_sec')) {
                $table->decimal('rate_per_sec', 10, 4)->nullable()->after('video_style');
            }
            if (! Schema::hasColumn('call_sessions', 'billed_seconds')) {
                $table->unsignedInteger('billed_seconds')->default(0)->after('duration_seconds');
            }
            if (! Schema::hasColumn('call_sessions', 'coins_charged')) {
                $table->decimal('coins_charged', 12, 2)->default(0)->after('billed_seconds');
            }
            if (! Schema::hasColumn('call_sessions', 'last_tick_at')) {
                $table->timestamp('last_tick_at')->nullable()->after('ended_at');
            }
        });

        if (! Schema::hasTable('popup_notifications')) {
            Schema::create('popup_notifications', function (Blueprint $table) {
                $table->id();
                $table->string('title', 160);
                $table->text('body');
                $table->dateTime('starts_at');
                $table->dateTime('ends_at');
                $table->string('audience', 24)->default('all'); // all | male | female | users
                $table->boolean('is_active')->default(true);
                $table->string('frequency', 24)->default('once'); // once | every_open
                $table->unsignedInteger('views_count')->default(0);
                $table->unsignedInteger('dismissals_count')->default(0);
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();
                $table->index(['is_active', 'starts_at', 'ends_at']);
            });
        }

        if (! Schema::hasTable('popup_notification_user')) {
            Schema::create('popup_notification_user', function (Blueprint $table) {
                $table->id();
                $table->foreignId('popup_notification_id')->constrained('popup_notifications')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->unique(['popup_notification_id', 'user_id'], 'popup_user_unique');
            });
        }

        if (! Schema::hasTable('popup_notification_dismissals')) {
            Schema::create('popup_notification_dismissals', function (Blueprint $table) {
                $table->id();
                $table->foreignId('popup_notification_id')->constrained('popup_notifications')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->timestamp('seen_at')->useCurrent();
                $table->unique(['popup_notification_id', 'user_id'], 'popup_dismiss_unique');
            });
        }

        // Prefer per-second call rates + per-message chat (requirements defaults).
        AppSetting::putMany([
            'audio_coins_per_sec' => 1,
            'video_open_coins_per_sec' => 10,
            'video_mask_coins_per_sec' => 10,
            'audio_coins_per_min' => 60,
            'video_open_coins_per_min' => 600,
            'video_mask_coins_per_min' => 600,
            'message_coins' => 10,
            'service_audio_enabled' => 1,
            'service_video_enabled' => 1,
            'service_message_enabled' => 1,
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('popup_notification_dismissals');
        Schema::dropIfExists('popup_notification_user');
        Schema::dropIfExists('popup_notifications');

        Schema::table('call_sessions', function (Blueprint $table) {
            foreach (['video_style', 'rate_per_sec', 'billed_seconds', 'coins_charged', 'last_tick_at'] as $col) {
                if (Schema::hasColumn('call_sessions', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
