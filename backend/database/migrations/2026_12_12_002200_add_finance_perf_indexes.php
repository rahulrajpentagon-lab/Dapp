<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('withdrawal_requests')) {
            Schema::table('withdrawal_requests', function (Blueprint $table) {
                // Composite helps pending/paid totals and history pagination.
                if (! $this->hasIndex('withdrawal_requests', 'withdrawal_requests_user_status_amount_index')) {
                    $table->index(['user_id', 'status', 'amount'], 'withdrawal_requests_user_status_amount_index');
                }
                if (! $this->hasIndex('withdrawal_requests', 'withdrawal_requests_status_created_index')) {
                    $table->index(['status', 'created_at'], 'withdrawal_requests_status_created_index');
                }
            });
        }

        if (Schema::hasTable('referrals')) {
            Schema::table('referrals', function (Blueprint $table) {
                if (! $this->hasIndex('referrals', 'referrals_referrer_rewarded_index')) {
                    $table->index(['referrer_id', 'rewarded_at'], 'referrals_referrer_rewarded_index');
                }
                if (! $this->hasIndex('referrals', 'referrals_referred_status_index')) {
                    $table->index(['referred_id', 'status'], 'referrals_referred_status_index');
                }
            });
        }

        if (Schema::hasTable('talk_usages')) {
            Schema::table('talk_usages', function (Blueprint $table) {
                if (! $this->hasIndex('talk_usages', 'talk_usages_peer_status_started_index')) {
                    $table->index(['peer_id', 'status', 'started_at'], 'talk_usages_peer_status_started_index');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('withdrawal_requests')) {
            Schema::table('withdrawal_requests', function (Blueprint $table) {
                $table->dropIndex('withdrawal_requests_user_status_amount_index');
                $table->dropIndex('withdrawal_requests_status_created_index');
            });
        }
        if (Schema::hasTable('referrals')) {
            Schema::table('referrals', function (Blueprint $table) {
                $table->dropIndex('referrals_referrer_rewarded_index');
                $table->dropIndex('referrals_referred_status_index');
            });
        }
        if (Schema::hasTable('talk_usages')) {
            Schema::table('talk_usages', function (Blueprint $table) {
                $table->dropIndex('talk_usages_peer_status_started_index');
            });
        }
    }

    private function hasIndex(string $table, string $index): bool
    {
        try {
            $connection = Schema::getConnection();
            $database = $connection->getDatabaseName();
            $row = $connection->selectOne(
                'select 1 as ok from information_schema.statistics where table_schema = ? and table_name = ? and index_name = ? limit 1',
                [$database, $table, $index]
            );

            return (bool) $row;
        } catch (\Throwable) {
            return false;
        }
    }
};
