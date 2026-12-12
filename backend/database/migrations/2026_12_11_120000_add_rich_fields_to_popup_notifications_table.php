<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Columns added to popup_notifications (all nullable / defaulted so existing rows keep working).
     *
     * @var array<string, callable(Blueprint): void>
     */
    private function popupColumns(): array
    {
        return [
            'name' => fn (Blueprint $t) => $t->string('name', 160)->nullable(),
            'popup_type' => fn (Blueprint $t) => $t->string('popup_type', 32)->nullable(),
            'image_url' => fn (Blueprint $t) => $t->string('image_url', 2048)->nullable(),
            'buttons' => fn (Blueprint $t) => $t->json('buttons')->nullable(),
            'design' => fn (Blueprint $t) => $t->json('design')->nullable(),
            'targeting' => fn (Blueprint $t) => $t->json('targeting')->nullable(),
            'priority' => fn (Blueprint $t) => $t->integer('priority')->default(0),
            'status' => fn (Blueprint $t) => $t->string('status', 16)->nullable(),
            'frequency_value' => fn (Blueprint $t) => $t->unsignedInteger('frequency_value')->nullable(),
            'clicks_count' => fn (Blueprint $t) => $t->unsignedInteger('clicks_count')->default(0),
            'release_notes' => fn (Blueprint $t) => $t->text('release_notes')->nullable(),
            'android_url' => fn (Blueprint $t) => $t->string('android_url', 2048)->nullable(),
            'ios_url' => fn (Blueprint $t) => $t->string('ios_url', 2048)->nullable(),
            'latest_version' => fn (Blueprint $t) => $t->string('latest_version', 32)->nullable(),
            'min_version' => fn (Blueprint $t) => $t->string('min_version', 32)->nullable(),
        ];
    }

    public function up(): void
    {
        Schema::table('popup_notifications', function (Blueprint $table) {
            foreach ($this->popupColumns() as $column => $define) {
                if (! Schema::hasColumn('popup_notifications', $column)) {
                    $define($table);
                }
            }
        });

        Schema::table('popup_notification_dismissals', function (Blueprint $table) {
            if (! Schema::hasColumn('popup_notification_dismissals', 'clicked_at')) {
                $table->timestamp('clicked_at')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('popup_notification_dismissals', function (Blueprint $table) {
            if (Schema::hasColumn('popup_notification_dismissals', 'clicked_at')) {
                $table->dropColumn('clicked_at');
            }
        });

        Schema::table('popup_notifications', function (Blueprint $table) {
            foreach (array_keys($this->popupColumns()) as $column) {
                if (Schema::hasColumn('popup_notifications', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
