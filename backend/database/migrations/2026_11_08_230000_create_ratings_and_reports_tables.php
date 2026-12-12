<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ratings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('rater_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('ratee_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedBigInteger('call_session_id')->nullable()->index();
            $table->unsignedTinyInteger('stars'); // 1–5
            $table->timestamps();

            $table->unique(['rater_id', 'call_session_id']);
            $table->index(['ratee_id', 'stars']);
        });

        Schema::create('reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('reporter_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('reported_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('reason', 80)->default('other');
            $table->text('details')->nullable();
            $table->timestamps();

            $table->index(['reported_user_id', 'created_at']);
        });

        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'rating_avg')) {
                $table->decimal('rating_avg', 3, 2)->nullable()->after('compatibility');
            }
            if (! Schema::hasColumn('users', 'rating_count')) {
                $table->unsignedInteger('rating_count')->default(0)->after('rating_avg');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'rating_count')) {
                $table->dropColumn('rating_count');
            }
            if (Schema::hasColumn('users', 'rating_avg')) {
                $table->dropColumn('rating_avg');
            }
        });
        Schema::dropIfExists('reports');
        Schema::dropIfExists('ratings');
    }
};
