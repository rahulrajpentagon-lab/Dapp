<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('withdrawal_requests', function (Blueprint $table) {
            $table->string('gateway', 32)->nullable()->after('status');
            $table->string('gateway_reference_id', 40)->nullable()->after('gateway');
            $table->string('gateway_payout_id', 80)->nullable()->after('gateway');
            $table->string('idempotency_key', 36)->nullable()->after('gateway_payout_id');
            $table->string('gateway_status', 32)->nullable()->after('idempotency_key');
            $table->timestamp('gateway_updated_at')->nullable()->after('gateway_status');
            $table->string('utr', 80)->nullable()->after('gateway_status');
            $table->string('failure_reason', 500)->nullable()->after('utr');
            $table->unique('gateway_payout_id');
            $table->unique('gateway_reference_id');
            $table->unique('idempotency_key');
        });
    }

    public function down(): void
    {
        Schema::table('withdrawal_requests', function (Blueprint $table) {
            $table->dropUnique(['gateway_payout_id']);
            $table->dropUnique(['gateway_reference_id']);
            $table->dropUnique(['idempotency_key']);
            $table->dropColumn([
                'gateway',
                'gateway_payout_id',
                'gateway_reference_id',
                'idempotency_key',
                'gateway_status',
                'gateway_updated_at',
                'utr',
                'failure_reason',
            ]);
        });
    }
};
