<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\CallSession;
use App\Models\Conversation;
use App\Models\Message;
use App\Support\CoinBilling;
use App\Support\SupportChat;
use Illuminate\Http\Request;

/**
 * Lightweight poll payload for badges, toasts, and incoming calls.
 * Avoids the heavy /dashboard recommended/likes/earnings work on every tick.
 */
class PulseController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $userId = (int) $user->id;
        SupportChat::maintainAfterResponse();

        $unreadMessages = Message::query()
            ->where('sender_id', '!=', $userId)
            ->where('is_read', false)
            ->whereIn('conversation_id', function ($q) use ($userId) {
                $q->select('id')
                    ->from('conversations')
                    ->where(function ($inner) use ($userId) {
                        $inner->where('user_one_id', $userId)->orWhere('user_two_id', $userId);
                    });
            })
            ->count();

        $unread = AppNotification::where('user_id', $userId)
            ->where('is_read', false)
            ->where('type', '!=', 'message')
            ->count();

        $latestNotifications = AppNotification::where('user_id', $userId)
            ->orderByDesc('id')
            ->limit(8)
            ->get(['id', 'type', 'title', 'body', 'href', 'is_read', 'created_at'])
            ->map(fn (AppNotification $n) => [
                'id' => $n->id,
                'type' => $n->type,
                'title' => $n->title,
                'body' => $n->body,
                'href' => $n->href,
                'read' => $n->is_read,
                'time' => $n->created_at->diffForHumans(),
            ]);

        $incomingCalls = CallSession::with('caller')
            ->where('callee_id', $userId)
            ->where('status', 'started')
            ->where('started_at', '>=', now()->subMinutes(2))
            ->orderByDesc('id')
            ->limit(3)
            ->get()
            ->map(function (CallSession $session) {
                $caller = $session->caller;

                return [
                    'id' => $session->id,
                    'kind' => $session->kind,
                    'status' => $session->status,
                    'startedAt' => optional($session->started_at)->toIso8601String(),
                    'profile' => $caller?->toCardArray(true),
                    'href' => '/app/call/'.($caller?->id ?? 0).'?kind='.$session->kind.'&session='.$session->id,
                ];
            })
            ->values();

        $isWoman = strcasecmp((string) $user->gender, 'Woman') === 0;

        return response()->json([
            'stats' => [
                'unread' => $unread,
                'unreadMessages' => $unreadMessages,
                'todayEarningsInr' => $isWoman ? CoinBilling::todayEarningsInr($user) : 0,
            ],
            'notifications' => $latestNotifications,
            'incomingCalls' => $incomingCalls,
            'supportChat' => SupportChat::userSummary($userId),
            'coins' => round((float) ($user->coins ?? 0), 2),
        ]);
    }
}
