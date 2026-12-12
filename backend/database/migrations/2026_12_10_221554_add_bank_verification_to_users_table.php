<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'bank_verification_status')) {
                $table->string('bank_verification_status', 32)->default('unverified')->after('ifsc');
            }
            if (! Schema::hasColumn('users', 'bank_verification_remarks')) {
                $table->string('bank_verification_remarks', 500)->nullable()->after('bank_verification_status');
            }
            if (! Schema::hasColumn('users', 'bank_verified_at')) {
                $table->timestamp('bank_verified_at')->nullable()->after('bank_verification_remarks');
            }
            if (! Schema::hasColumn('users', 'bank_submitted_at')) {
                $table->timestamp('bank_submitted_at')->nullable()->after('bank_verified_at');
            }

            $table->index(
                ['bank_verification_status', 'bank_submitted_at'],
                'users_bank_verification_queue'
            );
        });

        if (! Schema::hasTable('bank_verification_histories')) {
            Schema::create('bank_verification_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->string('status', 32);
                $table->string('previous_status', 32)->nullable();
                $table->string('actor', 120)->nullable();
                $table->string('remarks', 500)->nullable();
                $table->json('snapshot')->nullable();
                $table->timestamps();
                $table->index(['user_id', 'status']);
            });
        }

        DB::table('users')
            ->whereNotNull('legal_name')
            ->where('legal_name', '!=', '')
            ->whereNotNull('bank_name')
            ->where('bank_name', '!=', '')
            ->whereNotNull('account_number')
            ->where('account_number', '!=', '')
            ->whereNotNull('ifsc')
            ->where('ifsc', '!=', '')
            ->update([
                'bank_verification_status' => DB::raw("CASE WHEN payout_verified_at IS NOT NULL THEN 'verified' ELSE 'pending' END"),
                'bank_verified_at' => DB::raw('payout_verified_at'),
                'bank_submitted_at' => DB::raw('updated_at'),
            ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('bank_verification_histories');
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex('users_bank_verification_queue');

            foreach (['bank_submitted_at', 'bank_verified_at', 'bank_verification_remarks', 'bank_verification_status'] as $column) {
                if (Schema::hasColumn('users', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
