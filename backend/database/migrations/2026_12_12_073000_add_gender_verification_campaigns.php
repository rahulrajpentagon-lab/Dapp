<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('gender_verification_campaigns')) {
            Schema::create('gender_verification_campaigns', function (Blueprint $table) {
                $table->id();
                $table->string('title', 160);
                $table->string('description', 1000)->nullable();
                $table->boolean('enabled')->default(true);
                $table->boolean('mandatory')->default(false);
                $table->string('audience', 24)->default('both'); // male|female|both
                $table->string('target_mode', 32)->default('unverified'); // unverified|verified|all
                $table->boolean('online_only')->default(false);
                $table->boolean('active_only')->default(false);
                $table->boolean('all_unverified')->default(false);
                $table->json('member_ids')->nullable();
                $table->string('frequency', 32)->default('until_action'); // once|until_action|every_open
                $table->timestamp('starts_at')->nullable();
                $table->timestamp('ends_at')->nullable();
                $table->string('status', 24)->default('active'); // draft|active|cancelled|completed
                $table->string('created_by', 190)->nullable();
                $table->timestamps();
                $table->index(['status', 'enabled', 'starts_at']);
            });
        }

        if (! Schema::hasTable('gender_verification_requests')) {
            Schema::create('gender_verification_requests', function (Blueprint $table) {
                $table->id();
                $table->foreignId('campaign_id')->constrained('gender_verification_campaigns')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->string('status', 24)->default('pending'); // pending|submitted|approved|rejected|cancelled
                $table->string('source', 40)->default('admin_initiated'); // admin_initiated|admin_reverification
                $table->timestamp('notified_at')->nullable();
                $table->timestamp('submitted_at')->nullable();
                $table->timestamp('resolved_at')->nullable();
                $table->unsignedBigInteger('verification_id')->nullable();
                $table->timestamps();
                $table->unique(['campaign_id', 'user_id']);
                $table->index(['user_id', 'status']);
                $table->index(['status', 'updated_at']);
            });
        }

        if (Schema::hasTable('verifications')) {
            Schema::table('verifications', function (Blueprint $table) {
                if (! Schema::hasColumn('verifications', 'source')) {
                    $table->string('source', 40)->default('onboarding')->after('status');
                }
                if (! Schema::hasColumn('verifications', 'campaign_id')) {
                    $table->unsignedBigInteger('campaign_id')->nullable()->after('source');
                }
                if (! Schema::hasColumn('verifications', 'request_id')) {
                    $table->unsignedBigInteger('request_id')->nullable()->after('campaign_id');
                }
                if (! Schema::hasColumn('verifications', 'reviewed_by')) {
                    $table->string('reviewed_by', 190)->nullable()->after('verified_at');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('verifications')) {
            Schema::table('verifications', function (Blueprint $table) {
                foreach (['reviewed_by', 'request_id', 'campaign_id', 'source'] as $column) {
                    if (Schema::hasColumn('verifications', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
        Schema::dropIfExists('gender_verification_requests');
        Schema::dropIfExists('gender_verification_campaigns');
    }
};
