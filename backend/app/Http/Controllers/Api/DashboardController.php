<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\Conversation;
use App\Models\Like;
use App\Models\Message;
use App\Models\TalkUsage;
use App\Models\User;
use App\Support\CoinBilling;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();

        $recommendedQuery = User::query()
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->where('id', '!=', $user->id);

        $wantGender = DiscoverController::oppositeGender($user->gender);
        if ($wantGender) {
            $recommendedQuery->where('gender', $wantGender);
        }

        $recommended = $recommendedQuery
            ->orderByDesc('compatibility')
            ->limit(4)
            ->get()
            ->map(fn (User $p) => $p->toCardArray(true));

        // People who liked me
        $likes = Like::where('target_user_id', $user->id)->count();

        // Mutual likes
        $matches = Like::query()
            ->where('likes.user_id', $user->id)
            ->whereExists(function ($q) use ($user) {
                $q->selectRaw('1')
                    ->from('likes as reciprocal')
                    ->whereColumn('reciprocal.user_id', 'likes.target_user_id')
                    ->where('reciprocal.target_user_id', $user->id);
            })
            ->count();

        $chatIds = Conversation::query()
            ->where(function ($q) use ($user) {
                $q->where('user_one_id', $user->id)->orWhere('user_two_id', $user->id);
            })
            ->pluck('id');
        $chats = $chatIds->count();
        $unreadMessages = $chatIds->isEmpty()
            ? 0
            : Message::query()
                ->whereIn('conversation_id', $chatIds)
                ->where('sender_id', '!=', $user->id)
                ->where('is_read', false)
                ->count();
        $calls = TalkUsage::where('user_id', $user->id)->where('kind', 'audio')->count();
        $videos = TalkUsage::where('user_id', $user->id)->where('kind', 'video')->count();
        // Bell = non-chat alerts. Chat icon uses unreadMessages from the messages table.
        $unread = AppNotification::where('user_id', $user->id)
            ->where('is_read', false)
            ->where('type', '!=', 'message')
            ->count();
        $latestNotifications = AppNotification::where('user_id', $user->id)
            ->orderByDesc('id')
            ->limit(8)
            ->get()
            ->map(fn (AppNotification $n) => [
                'id' => $n->id,
                'type' => $n->type,
                'title' => $n->title,
                'body' => $n->body,
                'href' => $n->href,
                'read' => $n->is_read,
                'time' => $n->created_at->diffForHumans(),
            ]);

        $complete = 20;
        if ($user->registration_complete) {
            $complete = 100;
        } else {
            if ($user->email_verified_at) {
                $complete += 20;
            }
            if ($user->display_name) {
                $complete += 20;
            }
            if ($user->photos) {
                $complete += 20;
            }
            if ($user->bio) {
                $complete += 20;
            }
        }

        $earnings = CoinBilling::earningsPayload($user);

        return response()->json([
            'user' => $user->toProfileArray(),
            'stats' => [
                'likes' => $likes,
                'matches' => $matches,
                'calls' => $calls,
                'videos' => $videos,
                'chats' => $chats,
                'unread' => $unread,
                'unreadMessages' => $unreadMessages,
                'showEarnings' => $earnings['showEarnings'],
                'totalEarningsInr' => $earnings['totalEarningsInr'],
                'todayEarningsInr' => $earnings['todayEarningsInr'],
            ],
            'earnings' => $earnings,
            'notifications' => $latestNotifications,
            'profileComplete' => min(100, $complete),
            'recommended' => $recommended,
        ]);
    }
}
