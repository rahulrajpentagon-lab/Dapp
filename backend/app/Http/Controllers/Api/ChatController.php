<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\TalkPayment;
use App\Models\TalkUsage;
use App\Models\User;
use App\Services\ExpoPushService;
use App\Support\ChatPrivacy;
use App\Support\CoinBilling;
use App\Support\CommunicationPreferences;
use App\Support\TalkAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ChatController extends Controller
{
    public function index(Request $request)
    {
        $userId = (int) $request->user()->id;

        $rows = Conversation::with(['userOne', 'userTwo'])
            ->where(function ($q) use ($userId) {
                $q->where('user_one_id', $userId)->orWhere('user_two_id', $userId);
            })
            ->orderByDesc('last_message_at')
            ->orderByDesc('id')
            ->get();

        $ids = $rows->pluck('id')->all();
        $lastByConv = $ids === []
            ? collect()
            : Message::query()
                ->whereIn('id', Message::query()
                    ->selectRaw('MAX(id)')
                    ->whereIn('conversation_id', $ids)
                    ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
                    ->where(fn ($q) => $q
                        ->whereNull('meta->deleted_for_everyone')
                        ->orWhere('meta->deleted_for_everyone', false))
                    ->groupBy('conversation_id')
                )
                ->get(['id', 'conversation_id', 'type', 'body', 'created_at', 'sender_id'])
                ->keyBy('conversation_id');

        $unreadByConv = $ids === []
            ? collect()
            : Message::query()
                ->selectRaw('conversation_id, COUNT(*) as c')
                ->whereIn('conversation_id', $ids)
                ->where(function ($q) {
                    $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
                })
                ->where(fn ($q) => $q
                    ->whereNull('meta->deleted_for_everyone')
                    ->orWhere('meta->deleted_for_everyone', false))
                ->where('sender_id', '!=', $userId)
                ->where('is_read', false)
                ->groupBy('conversation_id')
                ->pluck('c', 'conversation_id');

        $usageByConv = $ids === []
            ? collect()
            : TalkUsage::query()
                ->whereIn('id', TalkUsage::query()
                    ->selectRaw('MAX(id)')
                    ->where('user_id', $userId)
                    ->whereIn('conversation_id', $ids)
                    ->where('kind', 'chat')
                    ->groupBy('conversation_id')
                )
                ->get()
                ->keyBy('conversation_id');

        $hiddenIds = $this->hiddenConversationIds($request->user());

        $seenPeers = [];
        $conversations = [];
        foreach ($rows as $c) {
            if (in_array((int) $c->id, $hiddenIds, true)) {
                continue;
            }
            $peerId = $c->otherUserId($userId);
            if (! $peerId || isset($seenPeers[$peerId])) {
                continue;
            }
            try {
                $other = $c->otherUser($userId);
            } catch (\Throwable) {
                continue;
            }
            if ((int) $other->id === $userId) {
                continue;
            }
            $seenPeers[$peerId] = true;
            $last = $lastByConv->get($c->id);
            $usage = $usageByConv->get($c->id);

            $conversations[] = [
                'id' => $c->id,
                'profile' => $other->toCardArray(true),
                'unread' => (int) ($unreadByConv[$c->id] ?? 0),
                'lastMessage' => $last ? [
                    'text' => ($last->type === 'image')
                        ? (trim((string) $last->body) !== '' ? $last->body : 'Photo')
                        : $last->body,
                    'time' => $last->created_at->format('g:i A'),
                    'from' => (int) $last->sender_id === $userId ? 'me' : 'them',
                    'type' => $last->type ?: 'text',
                ] : null,
                'usage' => $usage ? $usage->toArraySummary() : null,
            ];
        }

        return response()->json(['conversations' => $conversations]);
    }

    public function show(Request $request, int $id)
    {
        $userId = (int) $request->user()->id;
        $afterId = max(0, (int) $request->query('after', 0));
        $lite = $afterId > 0 || $request->boolean('lite');

        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        return response()->json(['conversation' => $this->threadPayload($request, $conversation, $afterId, $lite)]);
    }

    private function threadPayload(
        Request $request,
        Conversation $conversation,
        int $afterId = 0,
        bool $lite = false,
        ?TalkUsage $usage = null,
        ?User $other = null,
    ): array {
        $userId = (int) $request->user()->id;
        $this->purgeExpiredMessages((int) $conversation->id);

        // Viewer is in this thread — mark peer messages read on every fetch so
        // the sender gets WhatsApp-style blue ticks (including while both stay open).
        $marked = Message::where('conversation_id', $conversation->id)
            ->where('sender_id', '!=', $userId)
            ->where('is_read', false)
            ->update(['is_read' => true]);

        if ($marked > 0 || ! $lite) {
            AppNotification::where('user_id', $userId)
                ->where('type', 'message')
                ->where('href', '/app/chats/'.$conversation->id)
                ->where('is_read', false)
                ->update(['is_read' => true]);
        }

        $msgQuery = Message::query()
            ->where('conversation_id', $conversation->id)
            ->orderBy('id');
        if ($afterId > 0) {
            $msgQuery->where('id', '>', $afterId);
        }
        $msgQuery->where(function ($query) use ($userId): void {
            $query->where(function ($inner) use ($userId): void {
                // Sender keeps own media after recipient auto-delete; recipients only see unexpired.
                $inner->where('sender_id', $userId)
                    ->orWhere(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));
            });
        });
        $msgQuery->where(fn ($query) => $query
            ->whereNull('meta->deleted_for_everyone')
            ->orWhere('meta->deleted_for_everyone', false));
        // Soft-deleted media stays for the sender only.
        $msgQuery->where(function ($query) use ($userId): void {
            $query->where('sender_id', $userId)
                ->orWhere(fn ($q) => $q
                    ->whereNull('meta->deleted_for_recipient')
                    ->orWhere('meta->deleted_for_recipient', false));
        });

        $messages = $msgQuery
            ->get()
            ->map(fn (Message $m) => $m->toChatArray($userId))
            ->values();

        // Highest id of my messages the peer has already opened/read (for blue ticks on lite polls).
        $peerReadUpTo = (int) (Message::query()
            ->where('conversation_id', $conversation->id)
            ->where('sender_id', $userId)
            ->where('is_read', true)
            ->max('id') ?? 0);

        $payload = [
            'id' => $conversation->id,
            'messages' => $messages,
            'after' => $afterId,
            'peerReadUpTo' => $peerReadUpTo,
            'deletedIds' => array_map('intval', (array) Cache::get($this->deletedMessagesCacheKey((int) $conversation->id), [])),
        ];

        if (! $lite) {
            $other ??= $conversation->otherUser($userId);
            $user = $request->user();
            $usage ??= TalkAccess::canAccess($user, 'chat')
                ? $this->openChatUsage($user, (int) $other->id, $conversation->id)
                : TalkUsage::where('user_id', $userId)
                    ->where('conversation_id', $conversation->id)
                    ->where('kind', 'chat')
                    ->orderByDesc('id')
                    ->first();

            $payload['profile'] = $other->toCardArray(true);
            $payload['usage'] = $usage?->toArraySummary();
            $payload['privacy'] = ChatPrivacy::settings();
        }

        return $payload;
    }

    public function start(Request $request, int $profileId)
    {
        $user = $request->user();
        $userId = (int) $user->id;
        $peer = User::where('registration_complete', true)->where('status', 'active')->findOrFail($profileId);

        $one = min($userId, (int) $profileId);
        $two = max($userId, (int) $profileId);

        $conversation = Conversation::query()
            ->where(function ($q) use ($one, $two) {
                $q->where(function ($inner) use ($one, $two) {
                    $inner->where('user_one_id', $one)->where('user_two_id', $two);
                })->orWhere(function ($inner) use ($one, $two) {
                    $inner->where('user_one_id', $two)->where('user_two_id', $one);
                });
            })
            ->orderBy('id')
            ->first();

        if (! $conversation) {
            $conversation = Conversation::firstOrCreate(
                ['user_one_id' => $one, 'user_two_id' => $two],
                ['last_message_at' => now()],
            );
        } elseif ((int) $conversation->user_one_id !== $one || (int) $conversation->user_two_id !== $two) {
            $conversation->forceFill([
                'user_one_id' => $one,
                'user_two_id' => $two,
            ])->save();
        }

        $usage = $this->openChatUsage($user, (int) $profileId, $conversation->id);
        $this->unhideConversationFor($user, (int) $conversation->id);

        if ($request->boolean('thread')) {
            return response()->json([
                'conversationId' => $conversation->id,
                'conversation' => $this->threadPayload($request, $conversation, usage: $usage, other: $peer),
            ]);
        }

        return response()->json([
            'conversationId' => $conversation->id,
            'usage' => $usage?->toArraySummary(),
            'wallet' => CoinBilling::walletPayload($user),
        ]);
    }

    /** Hide this chat from the caller's inbox only (peer keeps their copy). */
    public function destroy(Request $request, int $id)
    {
        $user = $request->user();
        $userId = (int) $user->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $this->hideConversationFor($user, (int) $conversation->id);

        return response()->json([
            'message' => 'Chat deleted.',
            'id' => (int) $conversation->id,
        ]);
    }

    public function send(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'body' => 'required|string|max:2000',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Message required.', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        if ($deny = CoinBilling::assertMessage($user)) {
            return $deny;
        }

        $userId = (int) $user->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $peerId = $userId === $one ? $two : $one;
        $peer = User::whereKey($peerId)->where('status', 'active')->first();
        abort_unless($peer, 403, 'This member is unavailable.');
        if ($deny = CommunicationPreferences::denyIfUnavailable($peer, 'chat')) {
            return $deny;
        }
        $usage = $this->openChatUsage($user, $peerId, $conversation->id);

        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $userId,
            'type' => 'text',
            'body' => $request->body,
            'is_read' => false,
            'expires_at' => now()->addSeconds(ChatPrivacy::textTtlSeconds()),
        ]);

        $conversation->forceFill(['last_message_at' => now()])->save();
        $this->unhideConversationFor($user, (int) $conversation->id);
        $this->unhideConversationFor($peer, (int) $conversation->id);

        $charged = CoinBilling::chargeMessage($user, $message->id, $peerId, $conversation->id);

        if ($usage) {
            $updates = [
                'messages_sent' => (int) $usage->messages_sent + 1,
                'message_count' => (int) $usage->message_count + 1,
            ];
            if ($charged) {
                $meta = is_array($usage->meta) ? $usage->meta : [];
                $meta['coinsSpent'] = round(
                    ((float) ($meta['coinsSpent'] ?? 0)) + abs((float) $charged->amount),
                    2
                );
                $updates['meta'] = $meta;
            }
            $usage->forceFill($updates)->save();
        }

        $preview = Str::limit(trim((string) $request->body), 80, '…');
        $senderName = $user->display_name ?: $user->name ?: 'Someone';
        $msgTitle = $senderName.' sent a message';
        $msgBody = $preview !== '' ? $preview : 'New message';
        $msgHref = '/app/chats/'.$conversation->id;
        AppNotification::create([
            'user_id' => $peerId,
            'type' => 'message',
            'title' => $msgTitle,
            'body' => $msgBody,
            'href' => $msgHref,
            'is_read' => false,
        ]);
        $peer = User::find($peerId);
        if ($peer) {
            ExpoPushService::sendToUser(
                $peer,
                $msgTitle,
                $msgBody,
                [
                    'type' => 'message',
                    'href' => $msgHref,
                    'conversationId' => $conversation->id,
                ],
                'messages'
            );
        }

        $balance = CoinBilling::balance($user);

        return response()->json([
            'message' => $message->toChatArray($userId),
            'usage' => $usage?->toArraySummary(),
            'balance' => $balance,
            'lowCoins' => CoinBilling::isLow($user),
            'coinsCharged' => $charged ? abs((float) $charged->amount) : 0,
        ]);
    }

    /**
     * Send a chat image. Men are charged imageMessageCoins (default 30).
     * Accepts multipart `image` or JSON `imageBase64`.
     */
    public function sendImage(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'image' => 'nullable|file|max:12288',
            'imageBase64' => 'nullable|string',
            'image_base64' => 'nullable|string',
            'caption' => 'nullable|string|max:500',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid image upload.', 'errors' => $validator->errors()], 422);
        }

        $hasFile = $request->hasFile('image');
        $hasBase64 = is_string($request->input('imageBase64') ?: $request->input('image_base64'))
            && trim((string) ($request->input('imageBase64') ?: $request->input('image_base64'))) !== '';
        if (! $hasFile && ! $hasBase64) {
            return response()->json(['message' => 'Image required.'], 422);
        }

        $user = $request->user();
        if ($deny = CoinBilling::assertMessageImage($user)) {
            return $deny;
        }

        $userId = (int) $user->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $peerId = $userId === $one ? $two : $one;
        $peer = User::whereKey($peerId)->where('status', 'active')->first();
        abort_unless($peer, 403, 'This member is unavailable.');
        if ($deny = CommunicationPreferences::denyIfUnavailable($peer, 'chat')) {
            return $deny;
        }
        try {
            $path = $this->storeChatImage($request, $userId);
            if (! $path) {
                return response()->json(['message' => 'Could not process this image. Try another photo.'], 422);
            }

            $usage = $this->openChatUsage($user, $peerId, $conversation->id);
            $caption = trim((string) $request->input('caption', ''));
            $url = User::publicMediaUrl($path);

            $message = Message::create([
                'conversation_id' => $conversation->id,
                'sender_id' => $userId,
                'type' => 'image',
                'body' => $caption,
                'meta' => [
                    'path' => $path,
                    'url' => $url,
                    'receiverId' => $peerId,
                ],
                'is_read' => false,
                'expires_at' => null,
            ]);

            $conversation->forceFill(['last_message_at' => now()])->save();
            $this->unhideConversationFor($user, (int) $conversation->id);
            $this->unhideConversationFor($peer, (int) $conversation->id);

            $charged = CoinBilling::chargeMessageImage($user, $message->id, $peerId, $conversation->id);

            if ($usage) {
                $updates = [
                    'messages_sent' => (int) $usage->messages_sent + 1,
                    'message_count' => (int) $usage->message_count + 1,
                ];
                if ($charged) {
                    $meta = is_array($usage->meta) ? $usage->meta : [];
                    $meta['coinsSpent'] = round(
                        ((float) ($meta['coinsSpent'] ?? 0)) + abs((float) $charged->amount),
                        2
                    );
                    $updates['meta'] = $meta;
                }
                $usage->forceFill($updates)->save();
            }

            $senderName = $user->display_name ?: $user->name ?: 'Someone';
            $msgTitle = $senderName.' sent a photo';
            $msgBody = $caption !== '' ? Str::limit($caption, 80, '…') : 'Photo';
            $msgHref = '/app/chats/'.$conversation->id;
            AppNotification::create([
                'user_id' => $peerId,
                'type' => 'message',
                'title' => $msgTitle,
                'body' => $msgBody,
                'href' => $msgHref,
                'is_read' => false,
            ]);
            $peer = User::find($peerId);
            if ($peer) {
                ExpoPushService::sendToUser(
                    $peer,
                    $msgTitle,
                    $msgBody,
                    [
                        'type' => 'message',
                        'href' => $msgHref,
                        'conversationId' => $conversation->id,
                    ],
                    'messages'
                );
            }

            $balance = CoinBilling::balance($user);

            return response()->json([
                'message' => $message->toChatArray($userId),
                'usage' => $usage?->toArraySummary(),
                'balance' => $balance,
                'lowCoins' => CoinBilling::isLow($user),
                'coinsCharged' => $charged ? abs((float) $charged->amount) : 0,
            ]);
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['message' => 'Could not send image. Please try again.'], 500);
        }
    }

    /**
     * Send a short voice note (admin-configured max length, default 10s).
     * Accepts multipart `audio` or JSON `audioBase64`.
     */
    public function sendVoice(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'audio' => 'nullable|file|max:5120',
            'audioBase64' => 'nullable|string',
            'audio_base64' => 'nullable|string',
            'durationMs' => 'nullable|integer|min:200|max:180000',
            'mimeType' => 'nullable|string|max:80',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid voice upload.', 'errors' => $validator->errors()], 422);
        }

        $hasFile = $request->hasFile('audio');
        $hasBase64 = is_string($request->input('audioBase64') ?: $request->input('audio_base64'))
            && trim((string) ($request->input('audioBase64') ?: $request->input('audio_base64'))) !== '';
        if (! $hasFile && ! $hasBase64) {
            return response()->json(['message' => 'Voice note required.'], 422);
        }

        $user = $request->user();
        if ($deny = CoinBilling::assertMessageVoice($user)) {
            return $deny;
        }

        $userId = (int) $user->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $peerId = $userId === $one ? $two : $one;
        $peer = User::whereKey($peerId)->where('status', 'active')->first();
        abort_unless($peer, 403, 'This member is unavailable.');
        if ($deny = CommunicationPreferences::denyIfUnavailable($peer, 'chat')) {
            return $deny;
        }

        $maxMs = ChatPrivacy::voiceMaxSeconds() * 1000;
        $durationMs = min($maxMs, max(200, (int) $request->input('durationMs', $maxMs)));

        try {
            $path = $this->storeChatVoice($request, $userId);
            if (! $path) {
                return response()->json(['message' => 'Could not process this voice note. Try again.'], 422);
            }

            $usage = $this->openChatUsage($user, $peerId, $conversation->id);
            $url = User::publicMediaUrl($path);

            $message = Message::create([
                'conversation_id' => $conversation->id,
                'sender_id' => $userId,
                'type' => 'voice',
                'body' => 'Voice message',
                'meta' => [
                    'path' => $path,
                    'url' => $url,
                    'durationMs' => $durationMs,
                    'playbacks' => 0,
                ],
                'is_read' => false,
                'expires_at' => null,
            ]);

            $conversation->forceFill(['last_message_at' => now()])->save();
            $this->unhideConversationFor($user, (int) $conversation->id);
            $this->unhideConversationFor($peer, (int) $conversation->id);
            $charged = CoinBilling::chargeMessageVoice($user, $message->id, $peerId, $conversation->id);

            if ($usage) {
                $updates = [
                    'messages_sent' => (int) $usage->messages_sent + 1,
                    'message_count' => (int) $usage->message_count + 1,
                ];
                if ($charged) {
                    $meta = is_array($usage->meta) ? $usage->meta : [];
                    $meta['coinsSpent'] = round(
                        ((float) ($meta['coinsSpent'] ?? 0)) + abs((float) $charged->amount),
                        2
                    );
                    $updates['meta'] = $meta;
                }
                $usage->forceFill($updates)->save();
            }

            $senderName = $user->display_name ?: $user->name ?: 'Someone';
            $msgTitle = $senderName.' sent a voice note';
            $msgBody = 'Voice message';
            $msgHref = '/app/chats/'.$conversation->id;
            AppNotification::create([
                'user_id' => $peerId,
                'type' => 'message',
                'title' => $msgTitle,
                'body' => $msgBody,
                'href' => $msgHref,
                'is_read' => false,
            ]);
            $peer = User::find($peerId);
            if ($peer) {
                ExpoPushService::sendToUser(
                    $peer,
                    $msgTitle,
                    $msgBody,
                    [
                        'type' => 'message',
                        'href' => $msgHref,
                        'conversationId' => $conversation->id,
                    ],
                    'messages'
                );
            }

            return response()->json([
                'message' => $message->toChatArray($userId),
                'usage' => $usage?->toArraySummary(),
                'balance' => CoinBilling::balance($user),
                'lowCoins' => CoinBilling::isLow($user),
                'coinsCharged' => $charged ? abs((float) $charged->amount) : 0,
            ]);
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['message' => 'Could not send voice note. Please try again.'], 500);
        }
    }

    /** Receiver finished playback — delete after configured playback limit. */
    public function voicePlayed(Request $request, int $id, int $messageId)
    {
        $userId = (int) $request->user()->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $message = Message::query()
            ->where('conversation_id', $conversation->id)
            ->where('id', $messageId)
            ->where('type', 'voice')
            ->firstOrFail();

        $isReceiver = (int) $message->sender_id !== $userId;
        if (! $isReceiver) {
            return response()->json(['message' => $message->toChatArray($userId), 'deleted' => false]);
        }

        $meta = is_array($message->meta) ? $message->meta : [];
        $playbacks = (int) ($meta['playbacks'] ?? 0) + 1;
        $meta['playbacks'] = $playbacks;
        $meta['last_played_at'] = now()->toIso8601String();
        $meta['last_played_by'] = $userId;
        $message->meta = $meta;
        $message->save();

        $limit = ChatPrivacy::voicePlaybackLimit();
        if ($playbacks >= $limit) {
            $meta['deleted_for_recipient'] = true;
            $meta['deleted_for_recipient_at'] = now()->toIso8601String();
            $message->meta = $meta;
            $message->save();

            $key = $this->deletedMessagesCacheKey((int) $conversation->id);
            $deleted = Cache::get($key, []);
            $deleted = is_array($deleted) ? $deleted : [];
            $deleted[] = $messageId;
            Cache::put($key, array_slice(array_values(array_unique($deleted)), -200), now()->addDay());

            return response()->json(['deleted' => true, 'messageId' => $messageId]);
        }

        return response()->json([
            'deleted' => false,
            'message' => $message->fresh()->toChatArray($userId),
        ]);
    }

    /** Sender removes their own text message for both participants. */
    public function destroyMessage(Request $request, int $id, int $messageId)
    {
        $userId = (int) $request->user()->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $message = Message::query()
            ->where('conversation_id', $conversation->id)
            ->where('id', $messageId)
            ->firstOrFail();

        if ((int) $message->sender_id !== $userId) {
            return response()->json(['message' => 'You can only delete your own messages.'], 403);
        }

        if (($message->type ?: 'text') !== 'text') {
            return response()->json(['message' => 'Only text messages can be deleted.'], 422);
        }

        $meta = is_array($message->meta) ? $message->meta : [];
        $meta['deleted_for_everyone'] = true;
        $meta['deleted_at'] = now()->toIso8601String();
        $meta['deleted_by'] = $userId;
        $message->forceFill([
            'body' => '',
            'meta' => $meta,
            'is_read' => true,
        ])->save();

        // Tombstone so the other participant's incremental polls can drop the bubble.
        $key = $this->deletedMessagesCacheKey((int) $conversation->id);
        $deleted = Cache::get($key, []);
        $deleted = is_array($deleted) ? $deleted : [];
        $deleted[] = $messageId;
        Cache::put($key, array_slice(array_values(array_unique($deleted)), -200), now()->addDay());

        return response()->json(['deleted' => true, 'messageId' => $messageId]);
    }

    private function deletedMessagesCacheKey(int $conversationId): string
    {
        return 'chat.deleted-messages.'.$conversationId;
    }

    public function viewImage(Request $request, int $id, int $messageId)
    {
        $userId = (int) $request->user()->id;
        $conversation = Conversation::query()->findOrFail($id);
        $one = (int) $conversation->user_one_id;
        $two = (int) $conversation->user_two_id;
        if ($userId !== $one && $userId !== $two) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $message = Message::query()
            ->where('conversation_id', $conversation->id)
            ->where('id', $messageId)
            ->where('type', 'image')
            ->firstOrFail();

        if ($message->expires_at && $message->expires_at->isPast()) {
            $this->purgeExpiredMessages((int) $conversation->id);

            return response()->json(['message' => 'This photo has expired.'], 410);
        }

        $meta = is_array($message->meta) ? $message->meta : [];
        $isReceiver = (int) $message->sender_id !== $userId;

        if ($isReceiver && blank($meta['viewed_at'] ?? null)) {
            $meta['viewed_at'] = now()->toIso8601String();
            $meta['viewed_by'] = $userId;
            $message->meta = $meta;
            $message->expires_at = now()->addSeconds(ChatPrivacy::imageViewTtlSeconds());
            $message->save();
        } elseif (blank($meta['viewed_at'] ?? null)) {
            // Sender preview does not start the deletion timer.
            $meta['sender_previewed_at'] = now()->toIso8601String();
            $message->meta = $meta;
            $message->save();
        }

        $path = is_string($meta['path'] ?? null) ? $meta['path'] : null;
        $url = is_string($meta['url'] ?? null) && $meta['url'] !== ''
            ? $meta['url']
            : ($path ? User::publicMediaUrl($path) : null);

        $fresh = $message->fresh();

        return response()->json([
            'message' => $fresh->toChatArray($userId),
            'url' => $url,
            'receiverId' => (int) ($meta['receiverId'] ?? $message->sender_id === $one ? $two : $one),
            'expiresAt' => optional($fresh?->expires_at)?->clone()->utc()->format('Y-m-d\TH:i:s\Z'),
            'imageViewTtlSeconds' => ChatPrivacy::imageViewTtlSeconds(),
        ]);
    }

    private function purgeExpiredMessages(int $conversationId): void
    {
        $expired = Message::query()
            ->where('conversation_id', $conversationId)
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now())
            ->get();

        if ($expired->isEmpty()) {
            return;
        }

        $key = $this->deletedMessagesCacheKey($conversationId);
        $deleted = Cache::get($key, []);
        $deleted = is_array($deleted) ? $deleted : [];

        foreach ($expired as $message) {
            $meta = is_array($message->meta) ? $message->meta : [];
            // Keep media for the sender with a recipient-deleted status; hide from recipient.
            if (in_array($message->type, ['image', 'voice'], true) && empty($meta['deleted_for_recipient'])) {
                $meta['deleted_for_recipient'] = true;
                $meta['deleted_for_recipient_at'] = now()->toIso8601String();
                $message->forceFill([
                    'meta' => $meta,
                    'expires_at' => null,
                ])->save();
                $deleted[] = (int) $message->id;

                continue;
            }

            $path = $meta['path'] ?? null;
            if (is_string($path) && $path !== '' && in_array($message->type, ['image', 'voice'], true)) {
                Storage::disk('public')->delete($path);
            }
            $message->delete();
            $deleted[] = (int) $message->id;
        }

        Cache::put($key, array_slice(array_values(array_unique($deleted)), -200), now()->addDay());
    }

    private function storeChatVoice(Request $request, int $userId): ?string
    {
        $dir = 'chat-voice/'.$userId;
        $prefix = 'voice-'.time().'-'.Str::lower(Str::random(6));

        try {
            if ($request->hasFile('audio')) {
                $file = $request->file('audio');
                if (! $file || ! $file->isValid()) {
                    return null;
                }
                $mime = (string) ($file->getMimeType() ?: 'audio/m4a');
                $ext = match (true) {
                    str_contains($mime, 'mpeg'), str_contains($mime, 'mp3') => 'mp3',
                    str_contains($mime, 'wav') => 'wav',
                    str_contains($mime, '3gpp'), str_contains($mime, '3gp') => '3gp',
                    str_contains($mime, 'webm') => 'webm',
                    default => 'm4a',
                };
                $path = $dir.'/'.$prefix.'.'.$ext;
                Storage::disk('public')->put($path, file_get_contents($file->getRealPath()) ?: '');

                return $path;
            }

            $base64 = $request->input('audioBase64') ?: $request->input('audio_base64');
            if (! is_string($base64) || trim($base64) === '') {
                return null;
            }
            $ext = 'm4a';
            if (preg_match('#^data:audio/([\w+.-]+);base64,#i', $base64, $m)) {
                $base64 = substr($base64, strlen($m[0]));
                $rawExt = strtolower($m[1]);
                $ext = match (true) {
                    str_contains($rawExt, 'mpeg'), $rawExt === 'mp3' => 'mp3',
                    str_contains($rawExt, 'wav') => 'wav',
                    str_contains($rawExt, 'webm') => 'webm',
                    str_contains($rawExt, '3gpp') => '3gp',
                    default => 'm4a',
                };
            }
            $binary = base64_decode($base64, true);
            if ($binary === false || $binary === '') {
                return null;
            }
            $path = $dir.'/'.$prefix.'.'.$ext;
            Storage::disk('public')->put($path, $binary);

            return $path;
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    private function storeChatImage(Request $request, int $userId): ?string
    {
        $dir = 'chat-media/'.$userId;
        $prefix = 'chat-'.time().'-'.Str::lower(Str::random(6));

        try {
            if ($request->hasFile('image')) {
                $file = $request->file('image');
                if (! $file || ! $file->isValid()) {
                    return null;
                }
                $binary = file_get_contents($file->getRealPath());
                if ($binary === false || $binary === '') {
                    return null;
                }
                $mime = (string) ($file->getMimeType() ?: 'image/jpeg');
                $ext = match (true) {
                    str_contains($mime, 'png') => 'png',
                    str_contains($mime, 'webp') => 'webp',
                    str_contains($mime, 'gif') => 'gif',
                    default => 'jpg',
                };
                $path = $dir.'/'.$prefix.'.'.$ext;
                Storage::disk('public')->put($path, $binary);

                return $path;
            }

            $base64 = $request->input('imageBase64') ?: $request->input('image_base64');
            if (! is_string($base64) || trim($base64) === '') {
                return null;
            }
            if (preg_match('#^data:image/([\w+.-]+);base64,#i', $base64, $m)) {
                $base64 = substr($base64, strlen($m[0]));
                $ext = strtolower($m[1]);
                if ($ext === 'jpeg') {
                    $ext = 'jpg';
                }
                if (! in_array($ext, ['jpg', 'png', 'webp', 'gif'], true)) {
                    $ext = 'jpg';
                }
            } else {
                $ext = 'jpg';
            }
            $binary = base64_decode($base64, true);
            if ($binary === false || $binary === '') {
                return null;
            }
            // Soft size cap ~8MB decoded
            if (strlen($binary) > 8 * 1024 * 1024) {
                return null;
            }
            $path = $dir.'/'.$prefix.'.'.$ext;
            Storage::disk('public')->put($path, $binary);

            return $path;
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    private function openChatUsage(User $user, int $peerId, int $conversationId): TalkUsage
    {
        $existing = TalkUsage::where('conversation_id', $conversationId)
            ->where('user_id', $user->id)
            ->where('kind', 'chat')
            ->where('status', 'active')
            ->latest('id')
            ->first();

        if ($existing) {
            return $existing;
        }

        $plan = $user->gender === 'Man' ? TalkAccess::bestPlanFor($user, 'chat') : null;
        $paymentId = $user->gender === 'Man'
            ? TalkPayment::where('user_id', $user->id)->where('status', 'paid')->latest('id')->value('id')
            : null;

        return TalkUsage::create([
            'user_id' => $user->id,
            'peer_id' => $peerId,
            'kind' => 'chat',
            'conversation_id' => $conversationId,
            'talk_payment_id' => $paymentId,
            'plan_key' => $plan,
            'status' => 'active',
            'started_at' => now(),
            'meta' => ['openedBy' => $user->id],
        ]);
    }

    /** @return list<int> */
    private function hiddenConversationIds(User $user): array
    {
        $settings = is_array($user->settings) ? $user->settings : [];
        $hidden = $settings['hiddenConversations'] ?? [];
        if (! is_array($hidden)) {
            return [];
        }

        return array_values(array_unique(array_map('intval', $hidden)));
    }

    private function hideConversationFor(User $user, int $conversationId): void
    {
        $settings = is_array($user->settings) ? $user->settings : [];
        $hidden = $this->hiddenConversationIds($user);
        if (! in_array($conversationId, $hidden, true)) {
            $hidden[] = $conversationId;
        }
        $settings['hiddenConversations'] = array_values($hidden);
        $user->forceFill(['settings' => $settings])->save();
    }

    private function unhideConversationFor(User $user, int $conversationId): void
    {
        $settings = is_array($user->settings) ? $user->settings : [];
        $hidden = $this->hiddenConversationIds($user);
        $next = array_values(array_filter($hidden, fn (int $id) => $id !== $conversationId));
        if ($next === $hidden) {
            return;
        }
        $settings['hiddenConversations'] = $next;
        $user->forceFill(['settings' => $settings])->save();
    }
}
