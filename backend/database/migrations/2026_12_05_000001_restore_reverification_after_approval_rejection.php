<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $latestRejections = DB::table('withdrawal_requests as review')
            ->select('review.user_id')
            ->whereNotNull('review.verification_video_path')
            ->where('review.status', 'rejected')
            ->whereNotExists(function ($query) {
                $query->selectRaw('1')->from('withdrawal_requests as newer')
                    ->whereColumn('newer.user_id', 'review.user_id')
                    ->whereColumn('newer.id', '>', 'review.id')
                    ->whereNotNull('newer.verification_video_path');
            });

        DB::table('users')->whereIn('id', $latestRejections)
            ->where('payout_reverification_required', false)
            ->update(['payout_reverification_required' => true]);
    }

    public function down(): void
    {
        // The correction cannot be distinguished from a subsequent admin rejection.
    }
};
