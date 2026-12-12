<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;
use App\Models\Message;
use App\Models\TalkPayment;
use App\Http\Controllers\Api\TalkPlanController;
use App\Services\RazorpayService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('chat:expire-images', function (): void {
    Message::query()
        ->where('type', 'image')
        ->whereNotNull('expires_at')
        ->where('expires_at', '<=', now())
        ->orderBy('id')
        ->chunkById(100, function ($messages): void {
            foreach ($messages as $message) {
                $path = is_array($message->meta) ? ($message->meta['path'] ?? null) : null;
                if (is_string($path) && $path !== '') {
                    Storage::disk('public')->delete($path);
                }
                $message->delete();
            }
        });
})->purpose('Remove expired ephemeral chat images and their files');

Schedule::call(fn () => Artisan::call('chat:expire-images'))
    ->name('chat:expire-images')->everyMinute()->withoutOverlapping();

Artisan::command('wallet:reconcile-razorpay {--limit=25} {--dry-run}', function (RazorpayService $gateway, TalkPlanController $checkout): void {
    if (! $gateway->enabled()) {
        $this->warn('Razorpay is not configured.');
        return;
    }

    $dryRun = (bool) $this->option('dry-run');
    $limit = max(1, min(100, (int) $this->option('limit')));
    $payments = TalkPayment::query()->where('demo', false)->where('currency', 'INR')
        ->where('meta->provider', 'razorpay')->whereNotNull('meta->razorpay->order_id')
        ->whereIn('status', ['pending', 'processing', 'failed', 'paid'])
        ->where('created_at', '<=', now()->subMinutes(2))
        ->where(fn ($query) => $query->whereNull('reconcile_after')->orWhere('reconcile_after', '<=', now()))
        ->whereNotExists(function ($query) {
            $query->selectRaw('1')->from('coin_transactions')
                ->where('reference_type', 'talk_payment')->where('type', 'purchase')
                ->whereColumn('reference_id', 'talk_payments.id');
        })
        ->orderByRaw("CASE WHEN status = 'paid' THEN 0 ELSE 1 END")
        ->orderBy('reconcile_after')->orderBy('id')->limit($limit)->get();

    $verified = $credited = $errors = 0;
    foreach ($payments as $payment) {
        $order = (string) data_get($payment->meta, 'razorpay.order_id');
        if (! $dryRun) {
            $claimed = TalkPayment::query()->whereKey($payment->id)
                ->where(fn ($query) => $query->whereNull('reconcile_after')->orWhere('reconcile_after', '<=', now()))
                ->update(['reconcile_after' => now()->addMinutes(5)]);
            if (! $claimed) continue;
        }

        try {
            $attempt = collect($gateway->getOrderPayments($order))->first(fn ($candidate) =>
                ($candidate['status'] ?? null) === 'captured'
                && ($candidate['order_id'] ?? null) === $order
                && ($candidate['currency'] ?? null) === $payment->currency
                && (int) ($candidate['amount'] ?? -1) === (int) round((float) data_get($payment->meta, 'priceInr', $payment->amount) * 100)
                && (int) ($candidate['amount_refunded'] ?? 0) === 0
                && filled($candidate['id'] ?? null)
                && (! data_get($payment->meta, 'razorpay.payment_id') || $candidate['id'] === data_get($payment->meta, 'razorpay.payment_id'))
            );
            if ($attempt) {
                $verified++;
                if (! $dryRun && $checkout->reconcileCapturedRazorpayPayment($payment, $order, $attempt)['credited']) $credited++;
            }
            $delay = match (true) {
                $payment->created_at->gt(now()->subDay()) => 10,
                $payment->created_at->gt(now()->subDays(7)) => 60,
                default => 2880,
            };
        } catch (Throwable $error) {
            $errors++;
            $delay = min(360, 5 * (2 ** min(7, $payment->reconcile_attempts)));
            Log::warning('Razorpay recharge reconciliation failed', [
                'recharge_id' => $payment->id, 'order_id' => $order, 'attempt' => $payment->reconcile_attempts + 1,
                'exception' => get_class($error), 'code' => $error->getCode(),
            ]);
        }
        if (! $dryRun) {
            TalkPayment::query()->whereKey($payment->id)->update([
                'reconcile_attempts' => min(65535, $payment->reconcile_attempts + 1),
                'reconcile_after' => now()->addMinutes($delay),
            ]);
        }
    }
    $summary = ['checked' => $payments->count(), 'verified_captures' => $verified, 'credited' => $credited, 'errors' => $errors, 'dry_run' => $dryRun];
    if (! $dryRun && $payments->isNotEmpty()) Log::info('Razorpay recharge reconciliation run', $summary);
    $this->line(json_encode($summary, JSON_THROW_ON_ERROR));
})->purpose('Verify outstanding Razorpay recharges and recover missing wallet credits');

Schedule::call(fn () => Artisan::call('wallet:reconcile-razorpay'))
    ->name('wallet:reconcile-razorpay')->everyTenMinutes()->withoutOverlapping(15);

Artisan::command('support:chat-push {ticket} {event}', function (): void {
    $ticket = \App\Support\SupportChat::members()->with('user')->find((int) $this->argument('ticket'));
    if (! $ticket?->user) return;
    $status = $this->argument('event') === 'status';
    $settings = \App\Support\SupportChat::settings();
    if (! ($status ? $settings['pushStatuses'] : $settings['pushReplies'])) return;
    \App\Services\ExpoPushService::sendToUser($ticket->user, $settings['name'],
        $status ? 'Your support conversation status changed' : 'You have a new support reply', [
            'type' => 'support_chat', 'ticketId' => $ticket->id, 'href' => \App\Support\SupportChat::href($ticket->id),
        ]);
})->purpose('Send a private-content-free support chat push');

Artisan::command('support:maintain-chat', function (): void {
    $settings = \App\Support\SupportChat::settings();
    if ($settings['autoInactivity']) {
        $inactive = now()->subHours($settings['inactivityHours']);
        \App\Support\SupportChat::members()->where('status', 'awaiting_user')->where('waiting_since', '<=', $inactive)
            ->select('id')->chunkById(100, function ($rows) use ($inactive, $settings) {
                foreach ($rows as $row) {
                    $notify = \Illuminate\Support\Facades\DB::transaction(function () use ($row, $inactive, $settings) {
                        $ticket = \App\Support\SupportChat::members()->lockForUpdate()->find($row->id);
                        if (! $ticket || $ticket->status !== 'awaiting_user' || ! $ticket->waiting_since || $ticket->waiting_since > $inactive) return false;
                        \App\Support\SupportChat::transition($ticket, 'not_responding', null, 'Member response window elapsed.');
                        $ticket->save();
                        if ($settings['pushStatuses']) \App\Support\SupportChat::notify($ticket, 'Your support conversation status changed');
                        return $settings['pushStatuses'];
                    });
                    if ($notify) \App\Support\Background::artisan('support:chat-push '.$row->id.' status');
                }
            });
    }
    $cutoff = now()->subDays($settings['retentionDays']);
    \App\Support\SupportChat::members()->whereIn('status', ['solved', 'closed'])->where('resolved_at', '<=', $cutoff)
        ->select('id')->chunkById(100, function ($rows) use ($cutoff) {
            foreach ($rows as $row) {
                $paths = \Illuminate\Support\Facades\DB::transaction(function () use ($row, $cutoff) {
                    $ticket = \App\Support\SupportChat::members()->lockForUpdate()->find($row->id);
                    if (! $ticket || ! in_array($ticket->status, ['solved', 'closed'], true)
                        || ! $ticket->resolved_at || $ticket->resolved_at > $cutoff) return [];
                    $paths = $ticket->replies()->whereNotNull('attachment_path')->pluck('attachment_path')->all();
                    \App\Models\AppNotification::where('user_id', $ticket->user_id)->where('href', \App\Support\SupportChat::href($ticket->id))->delete();
                    $ticket->delete();
                    return $paths;
                });
                if ($paths) Storage::disk('local')->delete($paths);
            }
        });
})->purpose('Apply support-chat inactivity rules and finalized-conversation retention');

Schedule::call(fn () => Artisan::call('support:maintain-chat'))
    ->name('support:maintain-chat')->hourly()->withoutOverlapping();
