<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdminAccount;
use App\Models\AppSetting;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use App\Support\Background;
use App\Support\SupportChat;
use App\Support\WalletFinance;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class AdminSupportChatController extends Controller
{
    public function badge(Request $request)
    {
        SupportChat::admin($request);
        return response()->json(['unread' => (int) SupportChat::members()->where('unread_admin', '>', 0)->sum('unread_admin')]);
    }

    public function overview(Request $request)
    {
        SupportChat::admin($request);
        Cache::put('ixoya_support_staff_active', true, 65);
        SupportChat::maintainAfterResponse();
        $base = SupportChat::members()->whereNotNull('first_request_at');
        $counts = (clone $base)->selectRaw('status, COUNT(*) AS total')->groupBy('status')->pluck('total', 'status');
        $averages = collect(['first_response_at', 'resolved_at'])->mapWithKeys(function ($field) use ($base) {
            $seconds = DB::connection()->getDriverName() === 'sqlite'
                ? "((julianday($field) - julianday(first_request_at)) * 86400)"
                : "TIMESTAMPDIFF(SECOND, first_request_at, $field)";
            $avg = (clone $base)->whereNotNull($field)->selectRaw("AVG($seconds) AS seconds")->first()->seconds;
            return [$field => $avg === null ? null : max(0, (int) round($avg))];
        });
        return response()->json([
            'today' => (clone $base)->where('first_request_at', '>=', now('Asia/Kolkata')->startOfDay()->tz(config('app.timezone')))->count(),
            'unread' => (int) (clone $base)->sum('unread_admin'),
            'unreadThreads' => (clone $base)->where('unread_admin', '>', 0)->count(),
            'counts' => (object) $counts->all(), 'averageFirstResponseSeconds' => $averages['first_response_at'],
            'averageResolutionSeconds' => $averages['resolved_at'], 'online' => SupportChat::availability(),
        ]);
    }

    public function index(Request $request)
    {
        SupportChat::admin($request);
        $data = $request->validate([
            'q' => 'nullable|string|max:120', 'status' => ['nullable', Rule::in([...SupportChat::STATUSES, 'unread'])],
            'priority' => ['nullable', Rule::in(SupportChat::PRIORITIES)], 'category' => ['nullable', Rule::in(SupportChat::CATEGORIES)],
            'gender' => 'nullable|in:Man,Woman', 'online' => 'nullable|in:yes,no', 'assigned' => 'nullable|email:rfc|max:190',
            'sort' => 'nullable|in:latest,oldest,priority,unread', 'page' => 'nullable|integer|min:1',
            'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d|after_or_equal:from',
        ]);
        $query = SupportChat::members()->with('user')->whereNotNull('first_request_at');
        foreach (['priority', 'category', 'assigned'] as $key) {
            if (! empty($data[$key])) $query->where($key === 'assigned' ? 'assigned_admin' : $key, $data[$key]);
        }
        if (($data['status'] ?? '') === 'unread') $query->where('unread_admin', '>', 0);
        elseif (! empty($data['status'])) $query->where('status', $data['status']);
        if (! empty($data['from'])) $query->where('first_request_at', '>=', $data['from'].' 00:00:00');
        if (! empty($data['to'])) $query->where('first_request_at', '<', \Illuminate\Support\Carbon::parse($data['to'])->addDay());
        if (! empty($data['gender'])) $query->whereHas('user', fn ($q) => $q->where('gender', $data['gender']));
        if (($data['online'] ?? '') === 'yes') $query->whereHas('user', fn ($q) => $q->currentlyOnline());
        if (($data['online'] ?? '') === 'no') $query->whereDoesntHave('user', fn ($q) => $q->currentlyOnline());
        if (! empty($data['q'])) {
            $text = trim($data['q']);
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $text).'%';
            $query->whereHas('user', function ($user) use ($text, $pattern) {
                $user->where(function ($q) use ($text, $pattern) {
                    foreach (['name', 'display_name', 'email', 'phone'] as $field) {
                        $q->orWhereRaw("$field LIKE ? ESCAPE '!'", [$pattern]);
                    }
                    if (ctype_digit($text)) $q->orWhere('id', (int) $text);
                });
            });
        }
        match ($data['sort'] ?? 'latest') {
            'priority' => $query->orderByRaw("CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END"),
            'unread' => $query->orderByDesc('unread_admin'),
            'oldest' => $query->orderByRaw("CASE WHEN status IN ('solved','closed') THEN 1 ELSE 0 END")->orderBy('first_request_at'),
            default => null,
        };
        return response()->json($query->orderByDesc('last_message_at')->orderByDesc('id')->simplePaginate(25)
            ->through(fn (SupportTicket $ticket) => $this->thread($ticket)));
    }

    public function show(Request $request, int $id)
    {
        $actor = SupportChat::admin($request);
        $ticket = SupportChat::members()->with('user')->findOrFail($id);
        $response = SupportChat::messages($request, $ticket, true) + ['thread' => $this->thread($ticket)];
        if (! $request->filled('after') && ! $request->filled('before')) {
            $user = $ticket->user;
            $response['member'] = [
                'email' => $user->email, 'phone' => $user->phone ? trim($user->phone_code.' '.$user->phone) : null,
                'gender' => $user->gender, 'status' => $user->status, 'verified' => (bool) $user->verified,
                'joinedAt' => $user->created_at?->toIso8601String(), 'activeAt' => $user->last_seen_at?->toIso8601String(),
                'legacyTickets' => SupportTicket::where('user_id', $user->id)->whereNull('chat_user_key')->count(),
            ];
            if (AdminAccount::isSuperAdmin($actor)) {
                $response['member']['finance'] = [
                    'balance' => (float) $user->coins,
                    'recharges' => WalletFinance::total(WalletFinance::payments()->where('p.user_id', $user->id)->where('p.status', 'paid')),
                    'spending' => -(float) WalletFinance::spending()->where('t.user_id', $user->id)->sum('amount'),
                    'withdrawalsPaid' => (float) DB::table('withdrawal_requests')->where('user_id', $user->id)->where('status', 'paid')->sum('amount'),
                ];
            }
            $response['quickReplies'] = SupportChat::settings()['quickReplies'];
            $response['operators'] = array_values(array_unique(array_filter([AdminAccount::superAdminEmail(), ...SupportChat::settings()['allowedAdmins']])));
        }
        return response()->json($response);
    }

    public function send(Request $request, int $id)
    {
        $actor = SupportChat::admin($request);
        return response()->json(['message' => SupportChat::send($request, SupportChat::members()->findOrFail($id), $actor)], 201);
    }

    public function read(Request $request, int $id)
    {
        SupportChat::admin($request);
        $data = $request->validate(['through' => 'required|integer|min:1']);
        SupportChat::read(SupportChat::members()->findOrFail($id), (int) $data['through'], true);
        return response()->noContent();
    }

    public function typing(Request $request, int $id)
    {
        SupportChat::admin($request);
        SupportChat::members()->findOrFail($id);
        Cache::put(SupportChat::typingKey($id, true), true, 8);
        return response()->noContent();
    }

    public function update(Request $request, int $id)
    {
        $actor = SupportChat::admin($request);
        $allowed = array_merge([AdminAccount::superAdminEmail()], SupportChat::settings()['allowedAdmins']);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(SupportChat::STATUSES)],
            'category' => ['sometimes', 'nullable', Rule::in(SupportChat::CATEGORIES)],
            'priority' => ['sometimes', Rule::in(SupportChat::PRIORITIES)],
            'assigned' => ['sometimes', 'nullable', Rule::in($allowed)],
            'note' => 'nullable|string|max:500',
        ]);
        $notify = DB::transaction(function () use ($actor, $data, $id) {
            $ticket = SupportChat::members()->lockForUpdate()->findOrFail($id);
            $changed = ! empty($data['status']) && $data['status'] !== $ticket->status;
            if ($changed) SupportChat::transition($ticket, $data['status'], $actor, $data['note'] ?? null);
            $changes = [];
            foreach (['category', 'priority', 'assigned'] as $key) {
                $column = $key === 'assigned' ? 'assigned_admin' : $key;
                if (array_key_exists($key, $data) && $data[$key] !== $ticket->{$column}) {
                    $changes[] = $key.': '.($ticket->{$column} ?: 'unset').' → '.($data[$key] ?: 'unset');
                    $ticket->{$column} = $data[$key];
                }
            }
            if ($changes) $ticket->replies()->create([
                'author_type' => 'system', 'internal' => true, 'admin_actor' => $actor, 'body' => implode('; ', $changes), 'created_at' => now(),
            ]);
            $ticket->save();
            $notify = $changed && SupportChat::settings()['pushStatuses'];
            if ($notify) SupportChat::notify($ticket, 'Your support conversation status changed');
            return $notify;
        }, 3);
        if ($notify) defer(fn () => Background::artisan('support:chat-push '.$id.' status'));
        return response()->noContent();
    }

    public function attachment(Request $request, int $id)
    {
        SupportChat::admin($request);
        $reply = SupportTicketReply::query()->findOrFail($id);
        SupportChat::members()->findOrFail($reply->support_ticket_id);
        return SupportChat::attachment($reply);
    }

    public function settings(Request $request)
    {
        SupportChat::admin($request, true);
        return response()->json(['settings' => SupportChat::settings()]);
    }

    public function saveSettings(Request $request)
    {
        $actor = SupportChat::admin($request, true);
        $data = $request->validate([
            'enabled' => 'required|boolean', 'name' => 'required|string|max:40', 'icon' => 'required|in:headset,chatbubbles,help-circle',
            'welcome' => 'required|string|max:500', 'availability' => 'required|in:when_staff_online,working_hours,offline',
            'workDays' => 'present|array|max:7', 'workDays.*' => 'integer|between:1,7|distinct',
            'workStart' => 'required|date_format:H:i', 'workEnd' => 'required|date_format:H:i|after:workStart',
            'offlineReply' => 'nullable|string|max:500', 'quickReplies' => 'present|array|max:20',
            'quickReplies.*' => 'required|string|max:1000', 'inactivityHours' => 'required|integer|min:1|max:720',
            'autoInactivity' => 'required|boolean', 'retentionDays' => 'required|integer|min:30|max:3650',
            'attachments' => 'present|array|max:2', 'attachments.*' => 'distinct|in:image,voice',
            'maxAttachmentMb' => 'required|integer|min:1|max:12', 'pushReplies' => 'required|boolean',
            'pushStatuses' => 'required|boolean', 'allowedAdmins' => 'present|array|max:50',
            'allowedAdmins.*' => 'email:rfc|max:190|distinct|exists:admin_accounts,email',
        ]);
        $data['offlineReply'] = $data['offlineReply'] ?? '';
        $data['workDays'] = array_map('intval', $data['workDays']);
        $data['allowedAdmins'] = array_values(array_unique(array_map('strtolower', $data['allowedAdmins'])));
        AppSetting::putMany([SupportChat::SETTINGS_KEY => json_encode($data, JSON_THROW_ON_ERROR)]);
        Cache::forget('ixoya_support_chat_settings_v1');
        \Illuminate\Support\Facades\Log::info('Support chat settings updated', ['actor' => $actor]);
        return response()->json(['settings' => SupportChat::settings()]);
    }

    private function thread(SupportTicket $ticket): array
    {
        $user = $ticket->user;
        return [
            'id' => $ticket->id, 'userId' => $ticket->user_id, 'name' => $user->display_name ?: $user->name,
            'photo' => $user->toCardArray(true)['photos'][0] ?? null, 'online' => $user->isCurrentlyOnline(),
            'status' => $ticket->status, 'priority' => $ticket->priority, 'category' => $ticket->category,
            'assigned' => $ticket->assigned_admin, 'unread' => (int) $ticket->unread_admin,
            'preview' => $ticket->last_message_preview, 'lastMessageAt' => $ticket->last_message_at?->toIso8601String(),
        ];
    }
}
