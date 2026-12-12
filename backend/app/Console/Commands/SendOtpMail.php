<?php

namespace App\Console\Commands;

use App\Mail\OtpMail;
use App\Models\OtpCode;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendOtpMail extends Command
{
    protected $signature = 'otp:send {id}';

    protected $description = 'Deliver a stored OTP email and report transport failures';

    public function handle(): int
    {
        $row = OtpCode::query()->find((int) $this->argument('id'));
        if (! $row || $row->consumed_at) {
            return self::SUCCESS;
        }

        $mailer = (string) config('mail.default');
        if ($mailer === 'log' || $mailer === 'array') {
            return self::SUCCESS;
        }

        try {
            Mail::mailer($mailer)->to($row->email)->send(new OtpMail((string) $row->code, (string) $row->purpose));
            Log::info('OTP mail sent', ['email' => $row->email, 'otp_id' => $row->id]);
        } catch (\Throwable $e) {
            Log::warning('OTP mail failed', ['email' => $row->email, 'otp_id' => $row->id, 'error' => $e->getMessage()]);

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
