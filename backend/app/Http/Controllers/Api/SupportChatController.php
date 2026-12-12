<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use App\Support\SupportChat;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

final class SupportChatController extends Controller
{
    public function summary(Request $request)
    {
        SupportChat::maintainAfterResponse();
        return response()->json(SupportChat::userSummary($request->user()->id));
    }

    public function start(Request $request)
    {
        $ticket = SupportChat::start($request->user());
        return response()->json(['id' => $ticket->id]);
    }

    public function show(Request $request, int $id)
    {
        $ticket = $this->own($request, $id);
        return response()->json(SupportChat::messages($request, $ticket, false) + [
            'support' => SupportChat::userSummary($request->user()->id),
        ]);
    }

    public function send(Request $request, int $id)
    {
        return response()->json(['message' => SupportChat::send($request, $this->own($request, $id), null)], 201);
    }

    public function read(Request $request, int $id)
    {
        $data = $request->validate(['through' => 'required|integer|min:1']);
        SupportChat::read($this->own($request, $id), (int) $data['through'], false);
        return response()->noContent();
    }

    public function typing(Request $request, int $id)
    {
        $this->own($request, $id);
        abort_unless(SupportChat::settings()['enabled'], 403);
        Cache::put(SupportChat::typingKey($id, false), true, 8);
        return response()->noContent();
    }

    public function attachment(Request $request, int $id)
    {
        $reply = SupportTicketReply::query()->findOrFail($id);
        $this->own($request, $reply->support_ticket_id);
        return SupportChat::attachment($reply);
    }

    private function own(Request $request, int $id): SupportTicket
    {
        return SupportChat::members()->where('user_id', $request->user()->id)->findOrFail($id);
    }
}
