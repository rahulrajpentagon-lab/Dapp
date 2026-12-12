<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;

class OtpMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $code,
        public string $purpose = 'login',
    ) {}

    public function envelope(): Envelope
    {
        // Put the code in the subject so each resend is a distinct inbox row
        // (same subject causes many clients to collapse/thread older OTPs).
        return new Envelope(
            subject: 'Ixoya code '.$this->code.' · '.Carbon::now()->format('g:i A'),
        );
    }

    public function content(): Content
    {
        $sentAt = Carbon::now()->format('M j, Y g:i:s A');
        $purposeLabel = match ($this->purpose) {
            'admin' => 'admin sign-in',
            'register' => 'registration',
            default => 'sign-in',
        };

        return new Content(
            htmlString: '<div style="font-family:Arial,sans-serif;line-height:1.5;color:#241c27">'
                .'<h2 style="color:#4c1d4f;margin:0 0 12px">Ixoya verification</h2>'
                .'<p style="margin:0 0 8px">Your latest <strong>'.e($purposeLabel).'</strong> code is:</p>'
                .'<p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#c83658;margin:12px 0">'
                .e($this->code)
                .'</p>'
                .'<p style="margin:0 0 8px;color:#6b5a63;font-size:13px">Sent at '.e($sentAt).'</p>'
                .'<p style="margin:0 0 8px">Verify this email code within <strong>15 minutes</strong>.</p>'
                .($this->purpose !== 'admin' ? '<p>The first code you successfully verify to create a new account becomes your reusable sign-in code. Keep it private. Future email codes can also be used while valid.</p>' : '')
                .'<p style="margin:0;color:#6b5a63;font-size:13px">'
                .'If you requested more than one email code, use the latest one.'
                .'</p>'
                .'</div>',
        );
    }
}
