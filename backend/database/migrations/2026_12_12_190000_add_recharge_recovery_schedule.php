<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('talk_payments', function (Blueprint $table) {
            $table->timestamp('reconcile_after')->nullable();
            $table->unsignedSmallInteger('reconcile_attempts')->default(0);
            $table->index(['demo', 'currency', 'status', 'reconcile_after', 'id'], 'wallet_recharge_due');
        });
        Schema::table('coin_transactions', function (Blueprint $table) {
            $table->index(['reference_type', 'reference_id', 'type'], 'wallet_recharge_ledger_ref');
        });
    }

    public function down(): void
    {
        Schema::table('coin_transactions', function (Blueprint $table) {
            $table->dropIndex('wallet_recharge_ledger_ref');
        });
        Schema::table('talk_payments', function (Blueprint $table) {
            $table->dropIndex('wallet_recharge_due');
            $table->dropColumn(['reconcile_after', 'reconcile_attempts']);
        });
    }
};
