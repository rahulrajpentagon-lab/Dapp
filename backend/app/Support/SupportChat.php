<?php

namespace App\Support;

use App\Models\AdminAccount;
use App\Models\AppNotification;
use App\Models\AppSetting;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

final class SupportChat
{
    public const SETTINGS_KEY = 'support_chat_settings';

    public const STATUSES = ['new', 'pending', 'in_progress', 'awaiting_user', 'not_responding', 'solved', 'closed', 'reopened'];

    public const CATEGORIES = ['Account & Login', 'Gender Verification', 'Wallet & Recharge', 'Earnings & Withdrawals',
        'Audio & Video Calls', 'Chat & Messaging', 'Referral Rewards', 'Privacy & Safety', 'Report or Block User', 'Technical Issues', 'Other'];

    public const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

    public const MIME_TYPES = [
        'image' => ['image/jpeg', 'image/png', 'image/webp'],
        'voice' => ['audio/mp4', 'audio/mpeg', 'audio/x-m4a', 'audio/ogg', 'audio/webm', 'video/webm', 'video/mp4', 'audio/wav', 'audio/x-wav', 'audio/aac'],
    ];

    public static function settings(): array
    {
        return Cache::remember('ixoya_support_chat_settings_v1', 120, fn () => array_replace([
            'enabled' => true,
            'name' => 'Ixoya Support',
            'icon' => 'headset',
            'welcome' => 'Hello! Welcome to Ixoya Support. How can we help you today?',
            'availability' => 'when_staff_online',
            'workDays' => [1, 2, 3, 4, 5, 6],
            'workStart' => '09:00',
            'workEnd' => '20:00',
            'offlineReply' => '',
            'quickReplies' => [],
            'inactivityHours' => 72,
            'autoInactivity' => true,
            'retentionDays' => 180,
            'attachments' => ['image', 'voice'],
            'maxAttachmentMb' => 6,
            'pushReplies' => true,
            'pushStatuses' => false,
            'allowedAdmins' => [],
        ], json_decode((string) AppSetting::getValue(self::SETTINGS_KEY), true) ?: []));
    }

    public static function admin(Request $request, bool $ownerOnly = false): string
    {
        $actor = strtolower((string) $request->attributes->get('admin_email', ''));
        abort_unless(AdminAccount::isSuperAdmin($actor)
            || (! $ownerOnly && $actor !== '' && in_array($actor, self::settings()['allowedAdmins'], true)), 403, 'Support chat access is required.');
        return $actor;
    }

    public static function members()
    {
        return SupportTicket::query()->whereNotNull('chat_user_key');
    }

    public static function availability(?array $settings = null): bool
    {
        $settings ??= self::settings();
        if (! $settings['enabled'] || $settings['availability'] === 'offline' || ! Cache::get('ixoya_support_staff_active')) {
            return false;
        }
        $now = now('Asia/Kolkata');
        return $settings['availability'] !== 'working_hours' || (
            in_array($now->dayOfWeekIso, $settings['workDays'], true)
            && $now->format('H:i') >= $settings['workStart'] && $now->format('H:i') < $settings['workEnd']
        );
    }

    public static function maintainAfterResponse(): void
    {
        if (app()->runningUnitTests()) return;
        $key = 'ixoya-support-maintenance:'.now()->format('YmdH');
        defer(function () use ($key) {
            if (! Cache::add($key, true, 3700)) return;
            if (! Background::artisan('support:maintain-chat')) Cache::forget($key);
        });
    }

    public static function userSummary(int $id): array
    {
        $settings = self::settings();
        $ticket = self::members()->where('chat_user_key', $id)->first(['id', 'unread_user', 'last_message_preview']);
        return [
            'enabled' => (bool) $settings['enabled'], 'name' => $settings['name'], 'icon' => $settings['icon'],
            'online' => self::availability($settings), 'id' => $ticket?->id, 'unread' => (int) ($ticket?->unread_user ?? 0),
            'preview' => $ticket?->last_message_preview, 'attachments' => $settings['attachments'],
            'maxAttachmentMb' => $settings['maxAttachmentMb'], 'retentionDays' => $settings['retentionDays'],
        ];
    }

    public static function start(User $user): SupportTicket
    {
        $settings = self::settings();
        abort_unless($settings['enabled'], 403, 'Support chat is currently unavailable.');
        return DB::transaction(function () use ($user, $settings) {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $existing = self::members()->where('chat_user_key', $user->id)->first();
            if ($existing) return $existing;
            $ticket = SupportTicket::create([
                'reference' => 'CHAT'.Str::upper(Str::random(18)), 'chat_user_key' => $user->id, 'user_id' => $user->id,
                'contact_email' => $user->email ?? '', 'subject' => 'Ixoya Support', 'description' => '',
                'fingerprint' => hash('sha256', 'support-chat:'.$user->id), 'status' => 'new',
                'last_message_at' => now(), 'last_message_preview' => Str::limit($settings['welcome'], 155),
            ]);
            $ticket->replies()->create(['author_type' => 'system', 'body' => $settings['welcome'], 'created_at' => now()]);
            return $ticket;
        }, 3);
    }

    public static function messages(Request $request, SupportTicket $ticket, bool $admin): array
    {
        $data = $request->validate(['after' => 'nullable|integer|min:0', 'before' => 'nullable|integer|min:1']);
        $query = SupportTicketReply::query()->where('support_ticket_id', $ticket->id);
        if (! $admin) $query->where('internal', false);
        $after = (int) ($data['after'] ?? 0);
        $before = (int) ($data['before'] ?? 0);
        if ($after) $query->where('id', '>', $after)->orderBy('id');
        else $query->when($before, fn ($q) => $q->where('id', '<', $before))->latest('id');
        $rows = $query->limit(41)->get();
        $more = $rows->count() > 40;
        $rows = $rows->take(40);
        if (! $after) $rows = $rows->reverse();

        return [
            'messages' => $rows->map(fn ($reply) => self::message($reply, $admin))->values(),
            'hasOlder' => ! $after && $more, 'hasNewer' => $after > 0 && $more,
            'userReadId' => (int) $ticket->user_read_reply_id, 'adminReadId' => (int) $ticket->admin_read_reply_id,
            'status' => $ticket->status, 'typing' => (bool) Cache::get(self::typingKey($ticket->id, ! $admin)),
        ];
    }

    private static function message(SupportTicketReply $reply, bool $admin): array
    {
        return [
            'id' => $reply->id, 'author' => $reply->author_type, 'text' => $reply->body,
            'kind' => $reply->attachment_kind, 'mime' => $reply->attachment_mime,
            'attachment' => $reply->attachment_path ? ($admin ? '/admin/support-chat/attachments/' : '/support/chat/attachments/').$reply->id : null,
            'createdAt' => $reply->created_at?->toIso8601String(),
        ] + ($admin ? [
            'internal' => $reply->internal, 'actor' => $reply->admin_actor,
            'statusFrom' => $reply->status_from, 'statusTo' => $reply->status_to,
        ] : []);
    }

    public static function typingKey(int $id, bool $admin): string
    {
        return 'ixoya-support-typing:'.$id.':'.($admin ? 'staff' : 'member');
    }

    public static function read(SupportTicket $ticket, int $through, bool $admin): void
    {
        DB::transaction(function () use ($ticket, $through, $admin) {
            $locked = self::members()->lockForUpdate()->findOrFail($ticket->id);
            $column = $admin ? 'admin_read_reply_id' : 'user_read_reply_id';
            $unread = $admin ? 'unread_admin' : 'unread_user';
            $base = SupportTicketReply::where('support_ticket_id', $locked->id)->where('internal', false);
            $actual = (int) (clone $base)->where('id', '<=', $through)->max('id');
            if ($actual <= $locked->{$column}) return;
            $locked->{$column} = $actual;
            $locked->{$unread} = $base->where('id', '>', $actual)->where('author_type', $admin ? 'user' : 'admin')->count();
            $locked->saveQuietly();
            if (! $admin && $locked->unread_user === 0) {
                AppNotification::where('user_id', $locked->user_id)->where('href', self::href($locked->id))
                    ->where('is_read', false)->update(['is_read' => true]);
            }
        }, 3);
    }

    public static function send(Request $request, SupportTicket $ticket, ?string $actor): array
    {
        $admin = $actor !== null;
        $settings = self::settings();
        abort_unless($admin || $settings['enabled'], 403, 'Support chat is currently unavailable.');
        $data = $request->validate([
            'text' => 'nullable|string|max:5000', 'requestId' => 'required|uuid',
            'file' => 'nullable|file|max:'.((int) $settings['maxAttachmentMb'] * 1024),
            'kind' => 'required_with:file|nullable|in:image,voice', 'internal' => 'nullable|boolean',
        ]);
        $text = trim((string) ($data['text'] ?? ''));
        $file = $request->file('file');
        $internal = $admin && (bool) ($data['internal'] ?? false);
        abort_if($internal && $file, 422, 'Add internal notes as text.');
        abort_if($text === '' && ! $file, 422, 'Enter a message or attach a file.');
        $kind = $file ? $data['kind'] : null;
        $mime = $file?->getMimeType();
        abort_if($file && (! in_array($kind, $settings['attachments'], true)
            || ! in_array($mime, self::MIME_TYPES[$kind] ?? [], true)), 422, 'This attachment type is not supported.');
        $path = null;

        try {
            [$reply, $sent, $notify] = DB::transaction(function () use ($ticket, $file, $kind, $mime, $internal, $text, $actor, $admin, $data, $settings, &$path) {
                $locked = self::members()->lockForUpdate()->findOrFail($ticket->id);
                $prior = $locked->replies()->where('request_id', $data['requestId'])->first();
                if ($prior) {
                    abort_unless($prior->author_type === ($admin ? 'admin' : 'user') && $prior->admin_actor === $actor
                        && $prior->internal === $internal, 409, 'Message reference is already in use.');
                    return [$prior, false, false];
                }
                if ($file) {
                    $path = $file->store('private/support-chat/'.$locked->id, 'local');
                    abort_unless(is_string($path) && $path !== '', 503, 'Attachment could not be stored.');
                }
                $reply = $locked->replies()->create([
                    'author_type' => $admin ? 'admin' : 'user', 'author_user_id' => $admin ? null : $locked->user_id,
                    'admin_actor' => $actor, 'internal' => $internal, 'request_id' => $data['requestId'],
                    'body' => $text === '' ? null : $text, 'created_at' => now(),
                    'attachment_path' => $path, 'attachment_mime' => $mime, 'attachment_kind' => $kind,
                ]);
                if ($internal) return [$reply, true, false];

                $locked->last_message_at = now();
                $locked->last_message_preview = $text === '' ? ($kind === 'voice' ? 'Voice note' : 'Photo attachment') : Str::limit($text, 155);
                if ($admin) {
                    $locked->unread_user++;
                    if ($locked->first_request_at && ! $locked->first_response_at) $locked->first_response_at = now();
                    self::notify($locked, 'Ixoya Support sent you a message');
                } else {
                    $firstUnanswered = $locked->unread_admin === 0;
                    $locked->unread_admin++;
                    $locked->first_request_at ??= now();
                    if (in_array($locked->status, ['awaiting_user', 'not_responding', 'solved', 'closed'], true)) {
                        self::transition($locked, 'reopened', null, 'Member sent a message.');
                    }
                    if ($firstUnanswered && ! self::availability($settings) && $settings['offlineReply'] !== '') {
                        $locked->replies()->create(['author_type' => 'system', 'body' => $settings['offlineReply'], 'created_at' => now()]);
                    }
                }
                $locked->save();
                return [$reply, true, $admin && $settings['pushReplies']];
            });
        } catch (Throwable $error) {
            if ($path) Storage::disk('local')->delete($path);
            throw $error;
        }
        Cache::forget(self::typingKey($ticket->id, $admin));
        if ($notify && $sent) defer(fn () => Background::artisan('support:chat-push '.$ticket->id.' reply'));
        return self::message($reply, $admin);
    }

    public static function transition(SupportTicket $ticket, string $next, ?string $actor, ?string $note): void
    {
        if ($ticket->status === $next) return;
        $ticket->replies()->create([
            'author_type' => 'system', 'internal' => true, 'admin_actor' => $actor,
            'status_from' => $ticket->status, 'status_to' => $next, 'body' => $note, 'created_at' => now(),
        ]);
        $ticket->status = $next;
        $ticket->waiting_since = $next === 'awaiting_user' ? now() : null;
        $ticket->resolved_at = in_array($next, ['solved', 'closed'], true) ? ($ticket->resolved_at ?? now()) : null;
    }

    public static function notify(SupportTicket $ticket, string $body): void
    {
        AppNotification::create([
            'user_id' => $ticket->user_id, 'type' => 'support_chat', 'title' => 'Ixoya Support',
            'body' => $body, 'href' => self::href($ticket->id), 'is_read' => false,
        ]);
    }

    public static function href(int $id): string
    {
        return '/app/support/chat/'.$id;
    }

    public static function attachment(SupportTicketReply $reply)
    {
        abort_unless(! $reply->internal && $reply->attachment_path && Storage::disk('local')->exists($reply->attachment_path), 404);
        return Storage::disk('local')->response($reply->attachment_path, null, [
            'Content-Type' => $reply->attachment_mime, 'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
