<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\CallSession;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Rating;
use App\Models\TalkPayment;
use App\Models\TalkUsage;
use App\Models\User;
use App\Services\AgoraTokenService;
use App\Support\CoinBilling;
use App\Support\CommunicationPreferences;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class CallController extends Controller
{
    /**
     * Ring an available member of the opposite gender.
     */
    public function random(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'kind' => 'required|in:audio,video',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Choose an audio or video call.', 'errors' => $validator->errors()], 422);
        }

        $caller = $request->user();
        $kind = (string) $request->input('kind');
        $callerGender = strtolower(trim((string) $caller->gender));
        $findMan = CoinBilling::isWoman($caller);
        if (! $findMan && ! in_array($callerGender, ['man', 'male', 'm'], true)) {
            return response()->json(['message' => 'Random calls are available to men and women members.'], 422);
        }

        if ($deny = $this->assertCallingEnabled($kind)) {
            return $deny;
        }

        if (CallSession::userIsBusy((int) $caller->id)) {
            return response()->json(['message' => 'You are already on a call.'], 409);
        }

        $blockedIds = DB::table('blocks')
            ->where('user_id', $caller->id)
            ->pluck('blocked_user_id')
            ->all();
        $blockedBy = DB::table('blocks')
            ->where('blocked_user_id', $caller->id)
            ->pluck('user_id')
            ->all();
        $exclude = array_values(array_unique(array_merge(
            [(int) $caller->id],
            $blockedIds,
            $blockedBy,
            CallSession::busyUserIds(),
        )));

        $flag = $kind === 'video' ? 'video_enabled' : 'voice_enabled';
        $candidateGender = $findMan ? 'Man' : 'Woman';
        $candidates = User::query()
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->where('gender', $candidateGender)
            ->when($findMan, fn ($query) => $query->where('coins', '>=', CoinBilling::callEntryCoins($kind)))
            ->when(! $findMan, fn ($query) => $query->where($flag, true))
            ->currentlyOnline()
            ->speaksAny($caller->matchingLanguages())
            ->whereNotIn('id', $exclude)
            ->inRandomOrder()
            ->pluck('id');

        foreach ($candidates as $candidateId) {
            $response = $this->startCall((int) $caller->id, (int) $candidateId, $kind, $candidateGender);
            if ($response->getStatusCode() !== 409 || CallSession::userIsBusy((int) $caller->id)) {
                return $response;
            }
        }

        $label = $kind === 'video' ? 'a video call' : 'an audio call';
        $people = $findMan ? 'men with enough wallet credits' : 'women';

        return response()->json([
            'message' => 'No '.$people.' who match your language are free for '.$label.' right now. Try again in a moment.',
        ], 404);
    }

    public function start(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'profileId' => 'required|integer|exists:users,id',
            'kind' => 'required|in:audio,video',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid call request.', 'errors' => $validator->errors()], 422);
        }

        $caller = $request->user();
        $calleeId = (int) $request->input('profileId');
        $kind = (string) $request->input('kind');

        if ($deny = $this->assertCallingEnabled($kind)) {
            return $deny;
        }

        if ($calleeId === (int) $caller->id) {
            return response()->json(['message' => 'Cannot call yourself.'], 422);
        }

        return $this->startCall((int) $caller->id, $calleeId, $kind);
    }

    private function startCall(int $callerId, int $calleeId, string $kind, ?string $candidateGender = null)
    {
        return DB::transaction(function () use ($callerId, $calleeId, $kind, $candidateGender) {
            // Direct and random calls reserve the same users in a consistent lock order.
            $users = User::whereIn('id', [$callerId, $calleeId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $caller = $users->get($callerId);
            $callee = $users->get($calleeId);
            abort_unless($caller, 401);

            if ($candidateGender !== null) {
                $flag = $kind === 'video' ? 'video_enabled' : 'voice_enabled';
                $available = $callee && $callee->gender === $candidateGender
                    && $callee->registration_complete && $callee->status === 'active'
                    && $callee->isCurrentlyOnline()
                    && array_intersect($caller->matchingLanguages(), $callee->languages ?? []) !== []
                    && ($candidateGender === 'Man' || $callee->{$flag});
                if (! $available) {
                    return response()->json(['message' => 'This person is no longer available.'], 409);
                }
            } elseif ($callee && CoinBilling::isWoman($callee)) {
                if ($deny = CommunicationPreferences::denyIfUnavailable($callee, $kind)) {
                    return $deny;
                }
            }

            return $this->createCall($caller, $callee, $calleeId, $kind, $candidateGender === 'Man', $candidateGender !== null);
        });
    }

    private function createCall(User $caller, ?User $callee, int $calleeId, string $kind, bool $requireCalleeFunds, bool $random)
    {
        if (CallSession::userIsBusy($calleeId)) {
            return response()->json(['message' => 'This person is on another call right now. Try again shortly.'], 409);
        }

        if (CallSession::userIsBusy((int) $caller->id)) {
            return response()->json(['message' => 'You are already on a call.'], 409);
        }

        abort_unless($callee && $callee->registration_complete && $callee->status === 'active', 404);
        $videoStyle = $kind === 'video'
            ? CoinBilling::videoStyleForPair($caller, $callee)
            : null;

        if ($requireCalleeFunds && CoinBilling::balance($callee) < CoinBilling::callEntryCoins($kind, $videoStyle)) {
            return response()->json(['message' => 'This person no longer has enough wallet credits.'], 409);
        }

        // Man must have coins to place a call. Woman may always ring (man gated on answer).
        if ($deny = CoinBilling::assertCallStart($caller, $callee, $kind, $videoStyle)) {
            return $deny;
        }

        $payer = CoinBilling::payerBetween($caller, $callee);
        $partnerNeedsCoins = false;
        if ($payer && CoinBilling::isWoman($caller)) {
            $needed = CoinBilling::callEntryCoins($kind, $videoStyle);
            $partnerNeedsCoins = CoinBilling::balance($payer) + 0.0001 < $needed;
        }

        $ratePerSec = CoinBilling::callRatePerSec($kind, $videoStyle);
        $session = CallSession::create([
            'caller_id' => $caller->id,
            'callee_id' => $callee->id,
            'kind' => $kind,
            'video_style' => $videoStyle,
            'rate_per_sec' => $ratePerSec,
            'billed_seconds' => 0,
            'coins_charged' => 0,
            'status' => 'started',
            'started_at' => now(),
            'last_tick_at' => now(),
        ]);

        $paymentId = $payer
            ? TalkPayment::where('user_id', $payer->id)->where('status', 'paid')->latest('id')->value('id')
            : null;

        $usage = TalkUsage::create([
            'user_id' => $payer?->id ?? $caller->id,
            'peer_id' => $payer && (int) $payer->id === (int) $caller->id ? $callee->id : $caller->id,
            'kind' => $kind,
            'call_session_id' => $session->id,
            'talk_payment_id' => $paymentId,
            'plan_key' => 'coins',
            'status' => 'active',
            'started_at' => now(),
            'meta' => [
                'source' => 'call_start',
                'randomMatch' => $random,
                'videoStyle' => $videoStyle,
                'payerId' => $payer?->id,
                'callerId' => $caller->id,
                'calleeId' => $callee->id,
                'ratePerSec' => CoinBilling::callRatePerSec($kind, $videoStyle),
                'ratePerMin' => CoinBilling::callRatePerMin($kind, $videoStyle),
            ],
        ]);

        $callerName = $caller->display_name ?: $caller->name ?: 'Someone';
        $kindLabel = $kind === 'video' ? 'video call' : 'voice call';
        // Ensure a chat thread exists for the call summary after hangup.
        $one = min((int) $caller->id, (int) $callee->id);
        $two = max((int) $caller->id, (int) $callee->id);
        Conversation::firstOrCreate(
            ['user_one_id' => $one, 'user_two_id' => $two],
            ['last_message_at' => now()]
        );
        $callTitle = $callerName.' is calling';
        $callBody = 'Incoming '.$kindLabel.'. Answer to connect.';
        $callHref = '/app/call/'.$caller->id.'?kind='.$kind.'&session='.$session->id;
        $provider = AgoraTokenService::activeProvider();
        $agora = $provider === 'agora'
            ? AgoraTokenService::joinPayload((int) $session->id, (int) $caller->id)
            : null;

        if ($provider === 'agora' && ! $agora) {
            $session->update(['status' => 'missed', 'ended_at' => now()]);
            $usage->update(['status' => 'missed', 'ended_at' => now()]);

            return response()->json([
                'message' => 'Agora is not configured. Check AGORA_APP_ID and AGORA_APP_CERTIFICATE.',
                'provider' => 'agora',
            ], 503);
        }

        AppNotification::create([
            'user_id' => $callee->id,
            'type' => $kind === 'video' ? 'video_call' : 'call',
            'title' => $callTitle,
            'body' => $callBody,
            'href' => $callHref,
            'is_read' => false,
        ]);
        // Push delivery must not delay the caller's media setup.
        app()->terminating(static function () use ($callee, $callTitle, $callBody, $callHref, $session, $caller, $kind): void {
            \App\Services\ExpoPushService::sendToUser(
                $callee,
                $callTitle,
                $callBody,
                [
                    'type' => $kind === 'video' ? 'video_call' : 'call',
                    'href' => $callHref,
                    'sessionId' => $session->id,
                    'profileId' => (int) $caller->id,
                    'kind' => $kind,
                ],
                'incoming_calls_v2'
            );
        });

        return response()->json([
            'call' => [
                'id' => $session->id,
                'kind' => $session->kind,
                'status' => $session->status,
                'profile' => $callee->toCardArray(),
                'startedAt' => optional($session->started_at)->toIso8601String(),
                'usageId' => $usage->id,
                'videoStyle' => $videoStyle,
                'payerId' => $payer?->id,
                'ratePerSec' => $ratePerSec,
                'ratePerMin' => round($ratePerSec * 60, 4),
                'balance' => $payer ? CoinBilling::balance($payer) : null,
                'partnerNeedsCoins' => $partnerNeedsCoins,
                'provider' => $provider,
                'agora' => $agora,
            ],
            'provider' => $provider,
            'rates' => CoinBilling::rates(),
            'wallet' => CoinBilling::walletPayload($caller),
            'partnerNeedsCoins' => $partnerNeedsCoins,
        ]);
    }

    /** Ringing calls for the logged-in user (as callee). */
    public function incoming(Request $request)
    {
        $userId = (int) $request->user()->id;
        $items = CallSession::with('caller')
            ->where('callee_id', $userId)
            ->where('status', 'started')
            ->where('started_at', '>=', now()->subMinutes(2))
            ->orderByDesc('id')
            ->limit(5)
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

        return response()->json(['calls' => $items]);
    }

    public function show(Request $request, int $id)
    {
        $userId = (int) $request->user()->id;
        $lite = $request->boolean('lite');

        // Status-only polls stay tiny so hang-up / answer reflects in <1s.
        if ($lite) {
            $session = CallSession::query()->findOrFail($id);
            if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
                return response()->json(['message' => 'Forbidden'], 403);
            }

            return response()->json([
                'call' => [
                    'id' => $session->id,
                    'kind' => $session->kind,
                    'status' => $session->status,
                    'role' => $userId === (int) $session->caller_id ? 'caller' : 'callee',
                    'durationSeconds' => (int) $session->duration_seconds,
                ],
            ]);
        }

        $session = CallSession::with(['caller', 'callee'])->findOrFail($id);
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $peer = $userId === (int) $session->caller_id ? $session->callee : $session->caller;
        $provider = AgoraTokenService::activeProvider();

        // Do NOT mint a fresh Agora token on every poll — that forces clients to
        // leave/rejoin the channel and throws AgoraRTCError mid-call.
        // Tokens are issued on start / connect / agora-token only.
        return response()->json([
            'call' => [
                'id' => $session->id,
                'kind' => $session->kind,
                'status' => $session->status,
                'role' => $userId === (int) $session->caller_id ? 'caller' : 'callee',
                'startedAt' => optional($session->started_at)->toIso8601String(),
                'durationSeconds' => (int) $session->duration_seconds,
                'profile' => $peer?->toCardArray(true),
                'signal' => is_array($session->signal) ? $session->signal : new \stdClass,
                'provider' => $provider,
                'agoraChannel' => $provider === 'agora'
                    ? AgoraTokenService::channelForSession((int) $session->id)
                    : null,
            ],
            'provider' => $provider,
        ]);
    }

    public function connect(Request $request, int $id)
    {
        $session = CallSession::with(['caller', 'callee'])->findOrFail($id);
        $user = $request->user();
        $userId = (int) $user->id;
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        // Only the callee answering should move a ringing call to connected.
        // Caller already waits via polling; ignore duplicate connect from caller while ringing.
        if ($session->status === 'started' && $userId !== (int) $session->callee_id) {
            return response()->json([
                'call' => [
                    'id' => $session->id,
                    'kind' => $session->kind,
                    'status' => $session->status,
                ],
                'message' => 'Waiting for the other person to answer.',
            ]);
        }

        if (in_array($session->status, ['ended', 'missed'], true)) {
            return response()->json(['message' => 'This call has already ended.'], 409);
        }

        $caller = $session->caller;
        $callee = $session->callee;
        if ($caller && $callee) {
            $videoStyle = $session->kind === 'video'
                ? CoinBilling::videoStyleForPair($caller, $callee)
                : null;
            // Man must have coins to receive/talk. Woman can always answer.
            if ($deny = CoinBilling::assertCallTalk($user, $caller, $callee, $session->kind, $videoStyle)) {
                return $deny;
            }
        }

        $provider = AgoraTokenService::activeProvider();
        $agora = $provider === 'agora'
            ? AgoraTokenService::joinPayload((int) $session->id, $userId)
            : null;
        if ($provider === 'agora' && ! $agora) {
            return response()->json([
                'message' => 'Could not prepare call media. Please try again shortly.',
            ], 503);
        }

        if ($session->status !== 'connected') {
            $videoStyle = $session->video_style;
            if ($session->kind === 'video' && ! $videoStyle && $caller && $callee) {
                $videoStyle = CoinBilling::videoStyleForPair($caller, $callee);
            }
            $rate = (float) ($session->rate_per_sec ?: 0);
            if ($rate <= 0) {
                $rate = CoinBilling::callRatePerSec($session->kind, $videoStyle);
            }
            // Fresh WebRTC handshake each answer — drop stale SDP/ICE.
            // Lock the call rate so admin rate changes do not affect this live session.
            $session->update([
                'status' => 'connected',
                'signal' => null,
                'video_style' => $videoStyle,
                'rate_per_sec' => $rate,
                'last_tick_at' => now(),
            ]);
        }

        $usage = TalkUsage::where('call_session_id', $session->id)
            ->where('status', 'active')
            ->latest('id')
            ->first();
        if ($usage) {
            $meta = is_array($usage->meta) ? $usage->meta : [];
            $meta['connectedAt'] = now()->toIso8601String();
            $meta['answeredBy'] = $userId;
            $usage->update(['meta' => $meta]);
        }

        return response()->json([
            'call' => [
                'id' => $session->id,
                'kind' => $session->kind,
                'status' => $session->status,
                'provider' => $provider,
                'agora' => $agora,
            ],
            'provider' => $provider,
        ]);
    }

    /** Fresh Agora RTC token for an in-progress call. */
    public function agoraToken(Request $request, int $id)
    {
        $session = CallSession::findOrFail($id);
        $userId = (int) $request->user()->id;
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        if (AgoraTokenService::activeProvider() !== 'agora') {
            return response()->json(['message' => 'Agora is not the active call provider.'], 409);
        }

        $agora = AgoraTokenService::joinPayload((int) $session->id, $userId);
        if (! $agora) {
            return response()->json(['message' => 'Agora is not configured.'], 503);
        }

        return response()->json([
            'provider' => 'agora',
            'agora' => $agora,
        ]);
    }

    /**
     * ICE / TURN servers for WebRTC.
     * Without TURN, calls often connect only on the same Wi‑Fi and stay silent across networks.
     */
    public function iceServers()
    {
        $servers = [
            ['urls' => 'stun:stun.l.google.com:19302'],
            ['urls' => 'stun:stun1.l.google.com:19302'],
            ['urls' => 'stun:stun.cloudflare.com:3478'],
            ['urls' => 'stun:freeturn.net:3478'],
            ['urls' => 'stun:freeturn.net:5349'],
        ];

        $turnUrls = trim((string) env('TURN_URLS', ''));
        $turnUser = trim((string) env('TURN_USERNAME', ''));
        $turnPass = trim((string) env('TURN_CREDENTIAL', ''));

        if ($turnUrls !== '' && $turnUser !== '' && $turnPass !== '') {
            foreach (array_filter(array_map('trim', explode(',', $turnUrls))) as $url) {
                $servers[] = [
                    'urls' => $url,
                    'username' => $turnUser,
                    'credential' => $turnPass,
                ];
            }
        } else {
            // Free public TURN (rate-limited) so cross-network calls work out of the box.
            $servers[] = [
                'urls' => 'turn:freeturn.net:3478',
                'username' => 'free',
                'credential' => 'free',
            ];
            $servers[] = [
                'urls' => 'turn:freeturn.net:3478?transport=tcp',
                'username' => 'free',
                'credential' => 'free',
            ];
            $servers[] = [
                'urls' => 'turns:freeturn.net:5349',
                'username' => 'free',
                'credential' => 'free',
            ];
        }

        return response()->json([
            'iceServers' => $servers,
            'iceTransportPolicy' => 'all',
        ]);
    }

    /** Exchange WebRTC SDP / ICE via DB polling (shared hosting friendly). */
    public function signal(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'type' => 'required|in:offer,answer,ice',
            'payload' => 'required|array',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid signal.', 'errors' => $validator->errors()], 422);
        }

        $session = CallSession::findOrFail($id);
        $userId = (int) $request->user()->id;
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $role = $userId === (int) $session->caller_id ? 'caller' : 'callee';
        $type = (string) $request->input('type');
        $payload = $request->input('payload');
        $signal = is_array($session->signal) ? $session->signal : [];

        if ($type === 'offer') {
            $signal['offer'] = $payload;
            $signal['offerBy'] = $role;
        } elseif ($type === 'answer') {
            $signal['answer'] = $payload;
            $signal['answerBy'] = $role;
        } else {
            $key = $role.'Ice';
            $list = is_array($signal[$key] ?? null) ? $signal[$key] : [];
            $list[] = $payload;
            // Keep recent candidates only.
            $signal[$key] = array_slice($list, -40);
        }

        $session->update(['signal' => $signal]);

        return response()->json([
            'ok' => true,
            'call' => [
                'id' => $session->id,
                'status' => $session->status,
                'signal' => $signal,
            ],
        ]);
    }

    public function end(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'durationSeconds' => 'nullable|integer|min:0|max:86400',
            'status' => 'nullable|in:ended,missed',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid end payload.', 'errors' => $validator->errors()], 422);
        }

        $session = CallSession::findOrFail($id);
        $user = $request->user();
        $userId = (int) $user->id;
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        // Already finished by the other party — return current state, do not re-charge.
        if (in_array($session->status, ['ended', 'missed'], true)) {
            $payerFresh = null;
            $usage = TalkUsage::where('call_session_id', $session->id)->latest('id')->first();
            $meta = is_array($usage?->meta) ? $usage->meta : [];
            if (! empty($meta['payerId'])) {
                $payerFresh = User::find((int) $meta['payerId'])?->fresh();
            }

            return response()->json([
                'message' => 'Call already ended.',
                'call' => [
                    'id' => $session->id,
                    'kind' => $session->kind,
                    'status' => $session->status,
                    'durationSeconds' => $session->duration_seconds,
                ],
                'chatMessage' => null,
                'coinsCharged' => 0,
                'balance' => CoinBilling::balance($user->fresh()),
                'payerBalance' => $payerFresh ? CoinBilling::balance($payerFresh) : null,
                'lowCoins' => $payerFresh ? CoinBilling::isLow($payerFresh) : false,
                'rates' => CoinBilling::rates(),
                'wallet' => CoinBilling::walletPayload($user->fresh()),
            ]);
        }

        $duration = (int) $request->input('durationSeconds', 0);
        $status = $request->input('status', 'ended');
        $alreadyBilled = (int) ($session->billed_seconds ?? 0);
        $unpaidSeconds = max(0, $duration - $alreadyBilled);

        $usage = TalkUsage::where('call_session_id', $session->id)->latest('id')->first();
        $meta = is_array($usage?->meta) ? $usage->meta : [];
        $videoStyle = $session->video_style ?? ($meta['videoStyle'] ?? null);

        $caller = User::find($session->caller_id);
        $callee = User::find($session->callee_id);
        $payer = null;
        if (! empty($meta['payerId'])) {
            $payer = User::find((int) $meta['payerId']);
        }
        if (! $payer && $caller && $callee) {
            $payer = CoinBilling::payerBetween($caller, $callee);
        }
        if ($session->kind === 'video' && ! $videoStyle && $caller && $callee) {
            $videoStyle = CoinBilling::videoStyleForPair($caller, $callee);
        }

        $lockedRate = (float) ($session->rate_per_sec ?: 0);
        $tx = null;
        // Only charge unpaid seconds (ticks may have already billed mid-call).
        if ($payer && $status !== 'missed' && $unpaidSeconds > 0) {
            $tx = CoinBilling::chargeCall(
                $payer,
                $session->kind,
                $videoStyle,
                $unpaidSeconds,
                $session->id,
                $lockedRate > 0 ? $lockedRate : null
            );
        }

        $chargedNow = $tx ? abs((float) $tx->amount) : 0.0;
        $session->update([
            'status' => $status,
            'duration_seconds' => $duration,
            'billed_seconds' => $duration,
            'coins_charged' => round(((float) ($session->coins_charged ?? 0)) + $chargedNow, 2),
            'ended_at' => now(),
            'last_tick_at' => now(),
        ]);

        if ($usage) {
            if ($tx) {
                $meta['coinsCharged'] = abs((float) $tx->amount);
                $meta['coinTransactionId'] = $tx->id;
            }
            $usage->update([
                'status' => $status === 'missed' ? 'missed' : 'ended',
                'ended_at' => now(),
                'duration_seconds' => $duration,
                'meta' => $meta,
            ]);
        }

        // WhatsApp-style: drop a call summary into the chat thread with this partner.
        $chatMessage = $this->recordCallInChat($session, $status, $duration);

        $payerFresh = $payer?->fresh();

        return response()->json([
            'message' => 'Call ended.',
            'call' => [
                'id' => $session->id,
                'kind' => $session->kind,
                'status' => $session->status,
                'durationSeconds' => $session->duration_seconds,
            ],
            'chatMessage' => $chatMessage?->toChatArray($userId),
            'conversationId' => $chatMessage?->conversation_id,
            'usage' => $usage?->fresh()?->toArraySummary(),
            'coinsCharged' => $tx ? abs((float) $tx->amount) : 0,
            'balance' => $payerFresh && (int) $payerFresh->id === $userId
                ? CoinBilling::balance($payerFresh)
                : CoinBilling::balance($user->fresh()),
            'payerBalance' => $payerFresh ? CoinBilling::balance($payerFresh) : null,
            'lowCoins' => $payerFresh ? CoinBilling::isLow($payerFresh) : false,
            'rates' => CoinBilling::rates(),
            'wallet' => CoinBilling::walletPayload($user->fresh()),
        ]);
    }

    /**
     * Mid-call coin meter. Client reports elapsed connected seconds; backend
     * charges only the unpaid delta at the session-locked rate.
     */
    public function tick(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'elapsedSeconds' => 'required|integer|min:0|max:86400',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid tick.', 'errors' => $validator->errors()], 422);
        }

        $session = CallSession::findOrFail($id);
        $user = $request->user();
        $userId = (int) $user->id;
        if ($userId !== (int) $session->caller_id && $userId !== (int) $session->callee_id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        if (in_array($session->status, ['ended', 'missed'], true)) {
            return response()->json([
                'message' => 'Call already ended.',
                'code' => 'call_ended',
                'call' => [
                    'id' => $session->id,
                    'status' => $session->status,
                    'billedSeconds' => (int) $session->billed_seconds,
                    'coinsCharged' => (float) $session->coins_charged,
                ],
            ], 409);
        }

        if ($session->status !== 'connected') {
            $session->touch();

            return response()->json([
                'ok' => true,
                'status' => $session->status,
                'billedSeconds' => (int) $session->billed_seconds,
                'coinsCharged' => (float) $session->coins_charged,
                'balance' => CoinBilling::balance($user->fresh()),
                'needsTopUp' => false,
            ]);
        }

        $usage = TalkUsage::where('call_session_id', $session->id)->latest('id')->first();
        $meta = is_array($usage?->meta) ? $usage->meta : [];
        $videoStyle = $session->video_style ?? ($meta['videoStyle'] ?? null);
        $caller = User::find($session->caller_id);
        $callee = User::find($session->callee_id);
        $payer = null;
        if (! empty($meta['payerId'])) {
            $payer = User::find((int) $meta['payerId']);
        }
        if (! $payer && $caller && $callee) {
            $payer = CoinBilling::payerBetween($caller, $callee);
        }

        $elapsed = (int) $request->input('elapsedSeconds');
        $lockedRate = (float) ($session->rate_per_sec ?: CoinBilling::callRatePerSec($session->kind, $videoStyle));
        $session->forceFill(['last_tick_at' => now()])->save();

        if (! $payer || ! CoinBilling::isMan($payer)) {
            return response()->json([
                'ok' => true,
                'status' => $session->status,
                'billedSeconds' => (int) $session->billed_seconds,
                'coinsCharged' => (float) $session->coins_charged,
                'ratePerSec' => $lockedRate,
                'balance' => CoinBilling::balance($user->fresh()),
                'payerBalance' => null,
                'needsTopUp' => false,
                'secondsRemaining' => null,
            ]);
        }

        [$tx, $charged, $billedTotal, $payerBalance, $insufficient] = CoinBilling::chargeCallTick(
            $payer,
            $session->kind,
            $videoStyle,
            $elapsed,
            (int) $session->billed_seconds,
            $lockedRate,
            (int) $session->id
        );

        $session->update([
            'billed_seconds' => $billedTotal,
            'coins_charged' => round(((float) $session->coins_charged) + $charged, 2),
            'duration_seconds' => max((int) $session->duration_seconds, $elapsed),
            'last_tick_at' => now(),
            'rate_per_sec' => $lockedRate,
        ]);

        $secondsRemaining = $lockedRate > 0
            ? (int) floor(($payerBalance + 0.0001) / $lockedRate)
            : 0;

        if ($insufficient || $secondsRemaining < 1) {
            return response()->json([
                'ok' => false,
                'code' => 'insufficient_coins',
                'message' => 'Wallet credits exhausted. Recharge to continue the call.',
                'needsTopUp' => true,
                'status' => $session->status,
                'billedSeconds' => $billedTotal,
                'coinsCharged' => (float) $session->fresh()->coins_charged,
                'ratePerSec' => $lockedRate,
                'balance' => (int) $payer->id === $userId ? $payerBalance : CoinBilling::balance($user->fresh()),
                'payerBalance' => $payerBalance,
                'secondsRemaining' => $secondsRemaining,
                'profileId' => $userId === (int) $session->caller_id
                    ? (int) $session->callee_id
                    : (int) $session->caller_id,
                'kind' => $session->kind,
                'sessionId' => $session->id,
                'rates' => CoinBilling::rates(),
                'wallet' => CoinBilling::walletPayload($payer->fresh()),
            ], 402);
        }

        return response()->json([
            'ok' => true,
            'status' => $session->status,
            'billedSeconds' => $billedTotal,
            'coinsCharged' => (float) $session->fresh()->coins_charged,
            'chargedThisTick' => $charged,
            'ratePerSec' => $lockedRate,
            'balance' => (int) $payer->id === $userId ? $payerBalance : CoinBilling::balance($user->fresh()),
            'payerBalance' => $payerBalance,
            'needsTopUp' => false,
            'secondsRemaining' => $secondsRemaining,
            'lowCoins' => CoinBilling::isLow($payer->fresh()),
            'wallet' => CoinBilling::walletPayload($payer->fresh()),
        ]);
    }

    private function assertCallingEnabled(string $kind)
    {
        if (! config('calling.enabled', true)) {
            return response()->json(['message' => 'Calling is temporarily disabled.'], 503);
        }
        if ($kind === 'audio' && (! config('calling.audio_enabled', true) || ! CoinBilling::serviceEnabled('audio'))) {
            return response()->json(['message' => 'Audio calls are temporarily disabled.', 'code' => 'service_disabled'], 503);
        }
        if ($kind === 'video' && (! config('calling.video_enabled', true) || ! CoinBilling::serviceEnabled('video'))) {
            return response()->json(['message' => 'Video calls are temporarily disabled.', 'code' => 'service_disabled'], 503);
        }

        return null;
    }

    /** Create / reuse the DM conversation and append a call event message. */
    private function recordCallInChat(CallSession $session, string $status, int $duration): ?Message
    {
        $callerId = (int) $session->caller_id;
        $calleeId = (int) $session->callee_id;
        if ($callerId < 1 || $calleeId < 1) {
            return null;
        }

        // Idempotent: ending twice should not duplicate the bubble.
        $existing = Message::query()
            ->where('type', 'call')
            ->where('meta->callSessionId', $session->id)
            ->latest('id')
            ->first();
        if ($existing) {
            return $existing;
        }

        $one = min($callerId, $calleeId);
        $two = max($callerId, $calleeId);
        $conversation = Conversation::firstOrCreate(
            ['user_one_id' => $one, 'user_two_id' => $two],
            ['last_message_at' => now()]
        );

        $kind = $session->kind === 'video' ? 'video' : 'audio';
        $body = Message::formatCallBody($kind, $status, $duration);

        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $callerId,
            'type' => 'call',
            'body' => $body,
            'meta' => [
                'kind' => $kind,
                'status' => $status,
                'durationSeconds' => $duration,
                'callSessionId' => $session->id,
            ],
            'is_read' => false,
        ]);

        $conversation->update(['last_message_at' => now()]);

        return $message;
    }

    /** Rate the other party after a call ends (1–5 stars). */
    public function rate(Request $request, int $id)
    {
        $validator = Validator::make($request->all(), [
            'stars' => 'required|integer|min:1|max:5',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Pick a rating from 1 to 5.', 'errors' => $validator->errors()], 422);
        }

        $session = CallSession::findOrFail($id);
        $user = $request->user();
        $userId = (int) $user->id;
        $callerId = (int) $session->caller_id;
        $calleeId = (int) $session->callee_id;

        if ($userId !== $callerId && $userId !== $calleeId) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        if (! in_array($session->status, ['ended', 'missed'], true) && ! $session->ended_at) {
            return response()->json(['message' => 'Rate after the call ends.'], 422);
        }

        $rateeId = $userId === $callerId ? $calleeId : $callerId;
        $stars = (int) $request->input('stars');

        $rating = Rating::updateOrCreate(
            [
                'rater_id' => $userId,
                'call_session_id' => $session->id,
            ],
            [
                'ratee_id' => $rateeId,
                'stars' => $stars,
            ]
        );

        Rating::refreshUserStats($rateeId);
        $ratee = User::find($rateeId);

        return response()->json([
            'message' => 'Thanks for your rating.',
            'rating' => [
                'id' => $rating->id,
                'stars' => $rating->stars,
                'rateeId' => $rateeId,
            ],
            'profile' => $ratee ? [
                'id' => $ratee->id,
                'ratingAvg' => $ratee->rating_avg !== null ? round((float) $ratee->rating_avg, 1) : null,
                'ratingCount' => (int) ($ratee->rating_count ?? 0),
            ] : null,
        ]);
    }
}
