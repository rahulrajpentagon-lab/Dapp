<?php

namespace App\Mail;

use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class SupportTicketCreatedMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public SupportTicket $ticket,
        public ?SupportTicketReply $reply = null,
        public string $event = 'created',
    ) {}

    public function envelope(): Envelope
    {
        $ref = '#'.$this->ticket->reference;
        $subject = $this->event === 'user_reply'
            ? 'User replied on Ixoya support ticket '.$ref
            : 'New Ixoya support ticket '.$ref;

        return new Envelope(subject: $subject);
    }

    public function content(): Content
    {
        $ticket = $this->ticket;
        $user = $ticket->user;
        $when = optional($this->reply?->created_at ?? $ticket->created_at)->timezone(config('app.timezone'))->format('M j, Y g:i A');
        $body = e($this->reply?->body ?: $ticket->description);
        $body = nl2br($body);

        $html = '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#241c27">'
            .'<h2 style="color:#4c1d4f;margin:0 0 12px">Ixoya support</h2>'
            .'<p style="margin:0 0 12px">A member '.($this->event === 'user_reply' ? 'replied on' : 'opened').' ticket <strong>#'.e($ticket->reference).'</strong>.</p>'
            .'<p style="margin:0 0 4px"><strong>User:</strong> '.e($user?->display_name ?: $user?->name ?: 'Member').' (ID '.e((string) $ticket->user_id).')</p>'
            .'<p style="margin:0 0 4px"><strong>Account email:</strong> '.e($user?->email ?: '—').'</p>'
            .'<p style="margin:0 0 4px"><strong>Contact email:</strong> '.e($ticket->contact_email).'</p>'
            .'<p style="margin:0 0 4px"><strong>Issue:</strong> '.e($ticket->subject).'</p>'
            .'<p style="margin:0 0 4px"><strong>Status:</strong> '.e(SupportTicket::label($ticket->status)).'</p>'
            .'<p style="margin:0 0 12px"><strong>When:</strong> '.e((string) $when).'</p>'
            .'<p style="margin:0 0 6px"><strong>Message:</strong></p>'
            .'<p style="margin:0;white-space:normal">'.$body.'</p>'
            .'</div>';

        return new Content(htmlString: $html);
    }
}
