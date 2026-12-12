<?php

namespace App\Console\Commands;

use App\Mail\SupportTicketCreatedMail;
use App\Mail\SupportTicketUpdatedMail;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendSupportMail extends Command
{
    protected $signature = 'support:notify {ticket} {event} {reply?}';

    protected $description = 'Notify support or a member about a ticket and report delivery failures';

    public function handle(): int
    {
        $ticket = SupportTicket::query()->with('user')->find($this->argument('ticket'));
        if (! $ticket) {
            return self::SUCCESS;
        }

        $event = (string) $this->argument('event');
        $replyId = $this->argument('reply');
        $reply = $replyId
            ? SupportTicketReply::query()->where('support_ticket_id', $ticket->id)->find($replyId)
            : null;

        $mailer = (string) config('mail.default');
        if (in_array($mailer, ['log', 'array'], true)) {
            Log::info('support mail skipped for mailer', ['mailer' => $mailer, 'ticket' => $ticket->id, 'event' => $event]);

            return self::SUCCESS;
        }

        try {
            if ($event === 'updated') {
                $addresses = array_values(array_unique(array_filter([
                    strtolower(trim((string) $ticket->user?->email)),
                    strtolower(trim((string) $ticket->contact_email)),
                ])));
                if ($addresses !== []) {
                    Mail::to($addresses)->send(new SupportTicketUpdatedMail($ticket, $reply));
                }
            } else {
                $support = strtolower(trim((string) config('mail.support_address')));
                if ($support !== '') {
                    Mail::to($support)->send(new SupportTicketCreatedMail($ticket, $reply, $event));
                }
            }
        } catch (\Throwable $e) {
            Log::error('support mail failed', [
                'ticket' => $ticket->id,
                'event' => $event,
                'error' => $e->getMessage(),
            ]);

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
