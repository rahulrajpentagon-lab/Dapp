<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TalkPayment;
use App\Models\TalkUsage;
use Illuminate\Http\Request;

class TalkUsageController extends Controller
{
    public function index(Request $request)
    {
        $userId = $request->user()->id;

        $usages = TalkUsage::where('user_id', $userId)
            ->orderByDesc('id')
            ->limit(100)
            ->get()
            ->map(fn (TalkUsage $u) => $u->toArraySummary());

        $payments = TalkPayment::where('user_id', $userId)
            ->orderByDesc('id')
            ->limit(50)
            ->get()
            ->map(fn (TalkPayment $p) => [
                'id' => $p->id,
                'planKey' => $p->plan_key,
                'amount' => $p->amount,
                'currency' => $p->currency,
                'demo' => (bool) $p->demo,
                'status' => $p->status,
                'createdAt' => optional($p->created_at)->toIso8601String(),
            ]);

        $totals = [
            'chats' => TalkUsage::where('user_id', $userId)->where('kind', 'chat')->count(),
            'audioCalls' => TalkUsage::where('user_id', $userId)->where('kind', 'audio')->count(),
            'videoCalls' => TalkUsage::where('user_id', $userId)->where('kind', 'video')->count(),
            'messagesSent' => (int) TalkUsage::where('user_id', $userId)->sum('messages_sent'),
            'totalCallSeconds' => (int) TalkUsage::where('user_id', $userId)
                ->whereIn('kind', ['audio', 'video'])
                ->sum('duration_seconds'),
            'totalPaid' => (int) TalkPayment::where('user_id', $userId)->where('status', 'paid')->sum('amount'),
        ];

        return response()->json([
            'totals' => $totals,
            'usages' => $usages,
            'payments' => $payments,
        ]);
    }

    /** Close an active chat usage and stamp duration. */
    public function endChat(Request $request, int $id)
    {
        $usage = TalkUsage::where('id', $id)
            ->where('user_id', $request->user()->id)
            ->where('kind', 'chat')
            ->firstOrFail();

        if ($usage->status === 'active') {
            $started = $usage->started_at ?: $usage->created_at;
            $duration = max(0, now()->diffInSeconds($started));
            $usage->update([
                'status' => 'ended',
                'ended_at' => now(),
                'duration_seconds' => $duration,
            ]);
        }

        return response()->json([
            'message' => 'Chat session saved.',
            'usage' => $usage->fresh()->toArraySummary(),
        ]);
    }
}
