<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Support\Background;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AdminSupportTicketController extends Controller
{
    public function index(Request $request)
    {
        $status = (string) $request->query('status', 'all');
        $q = trim((string) $request->query('q', ''));
        $page = max(1, (int) $request->query('page', 1));
        $filters = $request->validate([
            'perPage' => 'integer|in:10,25,50,100',
            'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d',
            'sort' => 'nullable|in:newest,oldest',
        ]);
        $perPage = (int) ($filters['perPage'] ?? 40);
        $direction = ($filters['sort'] ?? '') === 'oldest' ? 'asc' : 'desc';

        $query = SupportTicket::query()->whereNull('chat_user_key')->with('user')->orderBy('updated_at', $direction)->orderBy('id', $direction);
        if (! empty($filters['from'])) {
            $query->whereDate('created_at', '>=', $filters['from']);
        }
        if (! empty($filters['to'])) {
            $query->whereDate('created_at', '<=', $filters['to']);
        }
        if ($status !== '' && $status !== 'all' && in_array($status, SupportTicket::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($q !== '') {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $q).'%';
            $query->where(function ($inner) use ($like) {
                $inner->where('reference', 'like', $like)
                    ->orWhere('subject', 'like', $like)
                    ->orWhere('contact_email', 'like', $like)
                    ->orWhere('description', 'like', $like)
                    ->orWhereHas('user', function ($user) use ($like) {
                        $user->where('name', 'like', $like)
                            ->orWhere('display_name', 'like', $like)
                            ->orWhere('email', 'like', $like);
                    });
            });
        }

        $total = (clone $query)->count();
        $tickets = $query->forPage($page, $perPage)->get()
            ->map(fn (SupportTicket $ticket) => $ticket->toAdminArray())
            ->values();

        $counts = SupportTicket::query()
            ->whereNull('chat_user_key')
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        return response()->json([
            'tickets' => $tickets,
            'total' => $total,
            'page' => $page,
            'perPage' => $perPage,
            'counts' => [
                'open' => (int) ($counts['open'] ?? 0),
                'in_progress' => (int) ($counts['in_progress'] ?? 0),
                'awaiting_user' => (int) ($counts['awaiting_user'] ?? 0),
                'resolved' => (int) ($counts['resolved'] ?? 0),
                'closed' => (int) ($counts['closed'] ?? 0),
            ],
        ]);
    }

    public function show(int $id)
    {
        $ticket = SupportTicket::query()->whereNull('chat_user_key')->with(['user', 'replies'])->find($id);
        abort_if(! $ticket, 404, 'Ticket not found.');

        return response()->json(['ticket' => $ticket->toAdminArray(true)]);
    }

    public function update(Request $request, int $id)
    {
        $data = $request->validate([
            'status' => ['required', 'string', Rule::in(SupportTicket::STATUSES)],
            'response' => ['nullable', 'string', 'max:5000'],
        ]);

        $ticket = SupportTicket::query()->whereNull('chat_user_key')->with('user')->find($id);
        abort_if(! $ticket, 404, 'Ticket not found.');

        $response = $this->clean((string) ($data['response'] ?? ''));
        $next = $data['status'];
        if ($response === '' && $next === $ticket->status) {
            return response()->json([
                'message' => 'Add a response or change the ticket status.',
            ], 422);
        }

        $from = $ticket->status;
        $reply = DB::transaction(function () use ($ticket, $response, $from, $next) {
            $reply = $ticket->replies()->create([
                'author_type' => 'admin',
                'body' => $response !== '' ? $response : null,
                'status_from' => $from !== $next ? $from : null,
                'status_to' => $from !== $next ? $next : null,
                'created_at' => now(),
            ]);
            $ticket->status = $next;
            if ($response !== '') {
                $ticket->last_admin_response = $response;
            }
            $ticket->save();

            return $reply;
        });

        Background::artisan('support:notify '.$ticket->id.' updated '.$reply->id);

        $ticket->load('replies');

        return response()->json([
            'message' => 'Ticket updated. The member will be emailed.',
            'ticket' => $ticket->toAdminArray(true),
        ]);
    }

    private function clean(string $value): string
    {
        $value = strip_tags($value);
        $value = str_replace(["\r\n", "\r"], "\n", $value);
        $value = preg_replace("/\n{3,}/", "\n\n", $value) ?? $value;

        return trim($value);
    }
}
