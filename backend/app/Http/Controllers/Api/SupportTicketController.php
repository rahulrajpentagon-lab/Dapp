<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use App\Support\Background;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SupportTicketController extends Controller
{
    public function index(Request $request)
    {
        $tickets = SupportTicket::query()
            ->whereNull('chat_user_key')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(100)
            ->get()
            ->map(fn (SupportTicket $ticket) => $ticket->toClientArray())
            ->values();

        return response()->json([
            'tickets' => $tickets,
            'total' => $tickets->count(),
        ]);
    }

    public function show(Request $request, int $id)
    {
        $ticket = $this->ownTicket($request, $id);
        $ticket->load('replies');

        return response()->json(['ticket' => $ticket->toClientArray(true)]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email:rfc', 'max:190'],
            'subject' => ['required', 'string', 'min:3', 'max:160'],
            'description' => ['required', 'string', 'min:10', 'max:5000'],
        ]);

        $user = $request->user();
        $subject = $this->clean($data['subject'], false);
        $description = $this->clean($data['description'], true);
        $email = strtolower(trim($data['email']));
        if (mb_strlen($subject) < 3 || mb_strlen($description) < 10) {
            return response()->json([
                'message' => 'Enter a subject and a description of at least 10 characters.',
            ], 422);
        }
        $fingerprint = SupportTicket::fingerprint($subject, $description);

        $recent = SupportTicket::query()
            ->whereNull('chat_user_key')
            ->where('user_id', $user->id)
            ->where('fingerprint', $fingerprint)
            ->where('created_at', '>=', now()->subMinutes(2))
            ->first();

        if ($recent) {
            return response()->json([
                'message' => 'You already submitted this issue. Your ticket number is #'.$recent->reference.'.',
                'reference' => $recent->reference,
            ], 409);
        }

        $ticket = DB::transaction(function () use ($user, $email, $subject, $description, $fingerprint) {
            $ticket = SupportTicket::query()->create([
                'reference' => 'TMP'.strtoupper(bin2hex(random_bytes(6))),
                'user_id' => $user->id,
                'contact_email' => $email,
                'subject' => $subject,
                'description' => $description,
                'fingerprint' => $fingerprint,
                'status' => 'open',
            ]);
            $ticket->reference = 'IX'.str_pad((string) $ticket->id, 6, '0', STR_PAD_LEFT);
            $ticket->save();

            $ticket->replies()->create([
                'author_type' => 'user',
                'author_user_id' => $user->id,
                'body' => $description,
                'status_to' => 'open',
                'created_at' => now(),
            ]);

            return $ticket;
        });

        $replyId = $ticket->replies()->latest('id')->value('id');
        Background::artisan('support:notify '.$ticket->id.' created '.((int) $replyId));

        return response()->json([
            'message' => 'Ticket submitted. Your reference number is #'.$ticket->reference.'.',
            'reference' => $ticket->reference,
            'ticket' => $ticket->fresh()->toClientArray(),
        ], 201);
    }

    public function reply(Request $request, int $id)
    {
        $data = $request->validate([
            'body' => ['required', 'string', 'min:2', 'max:5000'],
        ]);

        $ticket = $this->ownTicket($request, $id);
        if ($ticket->status === 'closed') {
            return response()->json(['message' => 'This ticket is closed. Open a new ticket if you still need help.'], 422);
        }

        $body = $this->clean($data['body'], true);
        $from = $ticket->status;
        $to = in_array($from, ['awaiting_user', 'resolved'], true) ? 'open' : $from;

        $reply = DB::transaction(function () use ($ticket, $request, $body, $from, $to) {
            $reply = $ticket->replies()->create([
                'author_type' => 'user',
                'author_user_id' => $request->user()->id,
                'body' => $body,
                'status_from' => $from !== $to ? $from : null,
                'status_to' => $from !== $to ? $to : null,
                'created_at' => now(),
            ]);
            if ($from !== $to) {
                $ticket->status = $to;
            }
            $ticket->touch();
            $ticket->save();

            return $reply;
        });

        Background::artisan('support:notify '.$ticket->id.' user_reply '.$reply->id);

        $ticket->load('replies');

        return response()->json([
            'message' => 'Reply sent.',
            'ticket' => $ticket->toClientArray(true),
        ]);
    }

    private function ownTicket(Request $request, int $id): SupportTicket
    {
        $ticket = SupportTicket::query()
            ->whereNull('chat_user_key')
            ->where('user_id', $request->user()->id)
            ->where('id', $id)
            ->first();

        abort_if(! $ticket, 404, 'Ticket not found.');

        return $ticket;
    }

    private function clean(string $value, bool $keepLines): string
    {
        $value = strip_tags($value);
        $value = str_replace(["\r\n", "\r"], "\n", $value);
        if (! $keepLines) {
            $value = preg_replace('/\s+/u', ' ', $value) ?? $value;
        } else {
            $value = preg_replace("/\n{3,}/", "\n\n", $value) ?? $value;
        }

        return trim($value);
    }
}
