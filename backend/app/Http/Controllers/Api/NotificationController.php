<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Services\ExpoPushService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class NotificationController extends Controller
{
    /** Register / clear the Expo push token for closed-app call & message alerts. */
    public function registerPushToken(Request $request)
    {
        $input = $request->all();
        if ($request->isJson() && ! array_key_exists('token', $input)) {
            // Older builds sent the token payload as a JSON string.
            $legacy = json_decode($request->getContent(), true);
            if (is_string($legacy)) {
                $input = json_decode($legacy, true) ?? [];
            }
        }

        $validator = Validator::make(is_array($input) ? $input : [], [
            'token' => 'present|nullable|string|max:191',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid push token.', 'errors' => $validator->errors()], 422);
        }

        $token = trim((string) ($validator->validated()['token'] ?? ''));
        if ($token !== '' && ! ExpoPushService::looksLikeExpoToken($token)) {
            return response()->json(['message' => 'Token must be an Expo push token.'], 422);
        }

        $user = $request->user();
        $user->forceFill([
            'expo_push_token' => $token !== '' ? $token : null,
        ])->save();

        // Drop this token from any other account (one device → one user).
        if ($token !== '') {
            \App\Models\User::query()
                ->where('id', '!=', $user->id)
                ->where('expo_push_token', $token)
                ->update(['expo_push_token' => null]);
        }

        return response()->json([
            'message' => $token !== '' ? 'Push notifications enabled.' : 'Push token cleared.',
            'registered' => $token !== '',
        ]);
    }

    public function index(Request $request)
    {
        $userId = (int) $request->user()->id;
        $items = AppNotification::where('user_id', $userId)
            ->orderByDesc('id')
            ->limit(100)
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

        return response()->json([
            'notifications' => $items,
            'unread' => AppNotification::where('user_id', $userId)->where('is_read', false)->count(),
        ]);
    }

    public function markRead(Request $request, int $id)
    {
        $userId = (int) $request->user()->id;
        $note = AppNotification::where('user_id', $userId)->where('id', $id)->firstOrFail();
        if (! $note->is_read) {
            $note->update(['is_read' => true]);
        }

        return response()->json([
            'message' => 'Marked as read.',
            'notification' => [
                'id' => $note->id,
                'read' => true,
            ],
            'unread' => AppNotification::where('user_id', $userId)->where('is_read', false)->count(),
        ]);
    }

    public function markAllRead(Request $request)
    {
        $userId = (int) $request->user()->id;
        AppNotification::where('user_id', $userId)
            ->where('is_read', false)
            ->update(['is_read' => true]);

        return response()->json([
            'message' => 'All caught up.',
            'unread' => 0,
        ]);
    }
}
