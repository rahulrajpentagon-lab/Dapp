<?php

namespace App\Mail;

use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class SupportTicketUpdatedMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public SupportTicket $ticket,
        public ?SupportTicketReply $reply = null,
    ) {}

    public function envelope(): Envelope
    {
        $ref = '#'.$this->ticket->reference;
        $subject = $this->ticket->status === 'resolved'
            ? 'Your Ixoya Support Ticket Has Been Resolved – '.$ref
            : 'Your Ixoya Support Ticket Was Updated – '.$ref;

        return new Envelope(subject: $subject);
    }

    public function content(): Content
    {
        $ticket = $this->ticket;
        $name = e($ticket->user?->display_name ?: $ticket->user?->name ?: 'User');
        $when = optional($this->reply?->created_at ?? $ticket->updated_at)
            ->timezone(config('app.timezone'))
            ->format('M j, Y g:i A');
        $response = trim((string) ($this->reply?->body ?: $ticket->last_admin_response ?: ''));
        $responseHtml = $response !== ''
            ? nl2br(e($response))
            : 'No additional response was added.';
        $intro = $ticket->status === 'resolved'
            ? 'Your reported issue has been reviewed and resolved by our support team.'
            : 'Our support team updated your ticket.';

        $html = '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#241c27">'
            .'<p style="margin:0 0 12px">Dear '.$name.',</p>'
            .'<p style="margin:0 0 12px">'.e($intro).'</p>'
            .'<p style="margin:0 0 8px"><strong>Ticket Details:</strong></p>'
            .'<ul style="margin:0 0 12px;padding-left:18px">'
            .'<li>Ticket ID: #'.e($ticket->reference).'</li>'
            .'<li>Issue: '.e($ticket->subject).'</li>'
            .'<li>Status: '.e(SupportTicket::label($ticket->status)).'</li>'
            .'<li>Updated: '.e((string) $when).'</li>'
            .'</ul>'
            .'<p style="margin:0 0 6px"><strong>Support Team Response:</strong></p>'
            .'<p style="margin:0 0 12px">'.$responseHtml.'</p>'
            .'<p style="margin:0 0 12px">Please log in to your Ixoya account and check whether the issue has been resolved.</p>'
            .'<p style="margin:0 0 12px">Thank you for contacting Ixoya Support Team.</p>'
            .'<p style="margin:0">Best Regards,<br>Ixoya Support Team</p>'
            .'</div>';

        return new Content(htmlString: $html);
    }
}
