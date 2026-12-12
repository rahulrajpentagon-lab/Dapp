<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdminAccount;
use App\Models\TalkPayment;
use App\Models\User;
use App\Services\RazorpayService;
use App\Support\CoinBilling;
use App\Support\WalletFinance as Finance;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

final class AdminRechargeController extends Controller
{
    public function index(Request $request)
    {
        $this->actor($request);
        $filters = $this->filters($request);
        $tab = $filters['tab'] ?? 'recharges';
        if ($tab === 'overview') return response()->json(Finance::overview(Finance::range($filters), $request->boolean('summary')));
        $page = Finance::report($tab, $filters)->simplePaginate(25)->through(fn ($row) => $this->present($row, $tab));
        $ids = $page->getCollection()->flatMap(fn ($row) => [$row['userId'], $row['recipientId'] ?? null])->filter()->unique();
        $photos = User::query()->whereIn('id', $ids)->get()->mapWithKeys(
            fn ($user) => [$user->id => $user->toCardArray(true)['photos'][0] ?? null]
        );
        return response()->json($page->through(fn ($row) => $row + [
            'photo' => $photos->get($row['userId']), 'recipientPhoto' => $photos->get($row['recipientId'] ?? 0),
        ]));
    }

    public function payment(Request $request, int $id)
    {
        $this->actor($request);
        $payment = Finance::report('recharges', ['period' => 'all'])->where('p.id', $id)->first();
        abort_unless($payment, 404);
        $credit = DB::table('coin_transactions')->where('reference_type', 'talk_payment')
            ->where('reference_id', $id)->where('user_id', $payment->user_id)
            ->where('type', 'purchase')->where('amount', '>', 0)->oldest('id')->first();
        return response()->json([
            'payment' => $this->present($payment, 'recharges'),
            'member' => $this->memberPayload((int) $payment->user_id),
            'credit' => $credit ? $this->present($credit, 'ledger') : null,
            'actions' => $this->history('payment_id', $id),
        ]);
    }

    public function member(Request $request, int $id)
    {
        $this->actor($request);
        return response()->json(['member' => $this->memberPayload($id), 'actions' => $this->history('user_id', $id)]);
    }

    public function export(Request $request)
    {
        $this->actor($request);
        $filters = $this->filters($request);
        $options = $request->validate(['format' => 'required|in:csv,excel', 'payment_id' => 'nullable|integer|min:1']);
        $tab = $filters['tab'] ?? 'recharges';
        abort_if($tab === 'overview', 422, 'Choose a transaction report.');
        $query = Finance::report($tab, $filters);
        if (isset($options['payment_id'])) {
            abort_unless($tab === 'recharges', 422);
            $query->where('p.id', $options['payment_id']);
        }
        $excel = $options['format'] === 'excel';
        $filename = "ixoya-$tab.".($excel ? 'xml' : 'csv');
        return response()->streamDownload(function () use ($query, $tab, $excel) {
            $stream = fopen('php://output', 'wb');
            fwrite($stream, $excel ? '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'
                .'<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Ixoya"><Table>' : "\xEF\xBB\xBF");
            $header = false;
            foreach ($query->lazy(500) as $row) {
                $values = $this->present($row, $tab);
                unset($values['gateway']);
                if (! $header) {
                    $this->exportRow($stream, array_keys($values), $excel);
                    $header = true;
                }
                $this->exportRow($stream, $values, $excel);
            }
            if (! $header) $this->exportRow($stream, ['No matching transactions'], $excel);
            if ($excel) fwrite($stream, '</Table></Worksheet></Workbook>');
            fclose($stream);
        }, $filename, [
            'Content-Type' => $excel ? 'application/xml; charset=UTF-8' : 'text/csv; charset=UTF-8',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function exportRow($stream, array $values, bool $excel): void
    {
        if (! $excel) {
            fputcsv($stream, array_map(fn ($value) => is_string($value)
                && preg_match('/^[\s]*[=+@-]|^[\t\r\n]/', $value) ? "'".$value : $value, $values), ',', '"', '');
            return;
        }
        fwrite($stream, '<Row>');
        foreach ($values as $value) {
            $type = is_int($value) || is_float($value) ? 'Number' : 'String';
            $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', (string) $value);
            fwrite($stream, '<Cell><Data ss:Type="'.$type.'">'.htmlspecialchars($clean, ENT_XML1 | ENT_SUBSTITUTE, 'UTF-8').'</Data></Cell>');
        }
        fwrite($stream, '</Row>');
    }

    public function note(Request $request, int $id)
    {
        $actor = $this->actor($request);
        $reason = $this->reason($request);
        $payment = TalkPayment::findOrFail($id);
        $this->audit($actor, 'note', $reason, $payment->user_id, $id);
        return response()->json(['ok' => true], 201);
    }

    public function adjust(Request $request, int $id)
    {
        $actor = $this->actor($request);
        $reason = $this->reason($request);
        $data = $request->validate([
            'amount' => 'required|numeric|decimal:0,2|between:-100000,100000',
            'request_id' => 'required|uuid',
            'confirmed' => 'required|accepted',
        ]);
        $delta = round((float) $data['amount'], 2);
        abort_if($delta == 0, 422, 'Amount must be nonzero.');
        return DB::transaction(function () use ($id, $actor, $reason, $data, $delta) {
            $user = User::query()->lockForUpdate()->findOrFail($id);
            $previous = DB::table('wallet_finance_audits')->where('request_id', $data['request_id'])->first();
            if ($previous) {
                $result = json_decode($previous->after, true);
                abort_unless((int) $previous->user_id === $id && $previous->actor_email === $actor->email
                    && $previous->reason === $reason && (float) ($result['delta'] ?? 0) === $delta, 409, 'Adjustment reference already used.');
                return response()->json($result);
            }
            $balance = (float) $user->coins;
            abort_if((int) round(($balance + $delta) * 100) < 0, 422, 'The adjustment exceeds the current balance.');
            $auditId = $this->audit($actor, 'adjustment', $reason, $id, null, ['balance' => $balance], null, $data['request_id']);
            $meta = ['source' => 'admin_recharges', 'auditId' => $auditId];
            $tx = $delta > 0
                ? CoinBilling::credit($user, $delta, 'adjust', $meta, 'wallet_finance_audit', $auditId)
                : CoinBilling::debit($user, -$delta, 'adjust', $meta, 'wallet_finance_audit', $auditId);
            $result = ['balance' => $tx->balance_after, 'transactionId' => $tx->id, 'delta' => $delta];
            DB::table('wallet_finance_audits')->where('id', $auditId)->update(['after' => json_encode($result)]);
            Cache::forget('admin_recharge_wallet_balance');
            return response()->json($result, 201);
        }, 3);
    }

    public function recheck(Request $request, int $id, RazorpayService $gateway, TalkPlanController $checkout)
    {
        $actor = $this->actor($request);
        $reason = $this->reason($request);
        $request->validate(['confirmed' => 'required|accepted']);
        $payment = TalkPayment::findOrFail($id);
        $orderId = data_get($payment->meta, 'razorpay.order_id');
        abort_unless(is_string($orderId) && $orderId !== '' && ! $payment->demo && $payment->currency === 'INR', 422, 'No live Razorpay order is recorded.');
        try {
            $order = $gateway->getOrder($orderId);
            $attempts = $gateway->getOrderPayments($orderId);
            $paise = (int) round(((float) data_get($payment->meta, 'priceInr', $payment->amount)) * 100);
            if (($order['id'] ?? null) !== $orderId || ($order['currency'] ?? null) !== 'INR' || (int) ($order['amount'] ?? -1) !== $paise) {
                throw new \RuntimeException('Razorpay order does not match the recorded amount or currency.');
            }
            $matches = collect($attempts)->filter(fn ($attempt) => ($attempt['order_id'] ?? null) === $orderId
                && ($attempt['currency'] ?? null) === 'INR' && (int) ($attempt['amount'] ?? -1) === $paise);
            $detail = $matches->first(fn ($attempt) => $attempt['id'] === data_get($payment->meta, 'razorpay.payment_id'))
                ?? $matches->first(fn ($attempt) => in_array($attempt['status'] ?? '', ['captured', 'refunded'], true)) ?? $matches->first() ?? [];
            $snapshot = [
                'status' => $detail['status'] ?? $order['status'] ?? null,
                'payment_id' => $detail['id'] ?? null, 'method' => $detail['method'] ?? null,
                'feePaise' => $detail['fee'] ?? null, 'taxPaise' => $detail['tax'] ?? null,
                'refundedPaise' => $detail['amount_refunded'] ?? null,
                'failure' => $detail['error_description'] ?? null,
                'checkedAt' => now()->toIso8601String(),
            ];
            DB::transaction(function () use ($id, $actor, $reason, $snapshot, $detail, $checkout, $orderId) {
                $current = TalkPayment::query()->lockForUpdate()->findOrFail($id);
                $credit = null;
                if (($detail['status'] ?? null) === 'captured' && (int) ($detail['amount_refunded'] ?? 0) === 0
                    && in_array($current->status, ['pending', 'failed', 'processing', 'paid'], true)) {
                    $credit = $checkout->reconcileCapturedRazorpayPayment($current, $orderId, $detail);
                    $current->refresh();
                }
                if ((int) ($detail['amount_refunded'] ?? 0) > 0) {
                    $checkout->recordRazorpayRefund($current, $detail);
                    $current->refresh();
                }
                $meta = $current->meta ?? [];
                $previous = $meta['finance_gateway'] ?? null;
                if ((int) ($previous['refundedPaise'] ?? 0) > (int) ($snapshot['refundedPaise'] ?? 0)) {
                    $snapshot['refundedPaise'] = $previous['refundedPaise'];
                }
                $meta['finance_gateway'] = $snapshot;
                DB::table('talk_payments')->where('id', $id)->update(['meta' => json_encode($meta)]);
                $this->audit($actor, 'recheck', $reason, $current->user_id, $id, $previous, $snapshot + ['walletCredit' => $credit]);
            });
        } catch (Throwable $error) {
            $this->audit($actor, 'recheck_failed', $reason, $payment->user_id, $id, null, ['result' => 'Not verified']);
            Log::warning('Admin recharge recheck failed', ['payment_id' => $id, 'exception' => get_class($error)]);
            abort(502, 'Could not reconcile this order with Razorpay.');
        }
        return $this->payment($request, $id);
    }

    public function refund(Request $request, int $id, RazorpayService $gateway)
    {
        $actor = $this->actor($request);
        $reason = $this->reason($request);
        $data = $request->validate(['confirmed' => 'required|accepted', 'request_id' => 'required|uuid']);
        $payment = TalkPayment::findOrFail($id);
        $order = data_get($payment->meta, 'razorpay.order_id');
        abort_unless($order && ! $payment->demo && $payment->currency === 'INR', 422, 'No live Razorpay recharge is recorded.');
        $paise = (int) round((float) data_get($payment->meta, 'priceInr', $payment->amount) * 100);
        $requestId = $data['request_id'];
        $prior = data_get($payment->meta, 'finance_refund_request');
        if ($prior) {
            abort_unless(($prior['request_id'] ?? null) === $requestId && ($prior['actor'] ?? null) === $actor->email
                && ($prior['reason'] ?? null) === $reason, 409, 'A refund has already been requested for this payment.');
            if (! empty($prior['gateway_refund_id'])) return $this->payment($request, $id);
            $gatewayId = $prior['payment_id'];
        } else {
            abort_unless(in_array($payment->status, ['pending', 'failed', 'processing'], true), 422, 'Only an uncredited checkout is eligible.');
            try {
                $attempt = collect($gateway->getOrderPayments($order))->first(fn ($row) =>
                    ($row['status'] ?? null) === 'captured' && ($row['order_id'] ?? null) === $order
                    && ($row['currency'] ?? null) === 'INR' && (int) ($row['amount'] ?? 0) === $paise
                    && (int) ($row['amount_refunded'] ?? 0) === 0);
            } catch (Throwable $error) {
                $this->audit($actor, 'refund_check_failed', $reason, $payment->user_id, $id);
                abort(502, 'Could not verify the payment with Razorpay.');
            }
            $gatewayId = $attempt['id'] ?? null;
            abort_unless($gatewayId, 422, 'No captured, unrefunded payment matches the recorded checkout.');
            DB::transaction(function () use ($id, $order, $gatewayId, $actor, $reason, $requestId) {
                $locked = TalkPayment::query()->lockForUpdate()->findOrFail($id);
                abort_unless(in_array($locked->status, ['pending', 'failed', 'processing'], true)
                    && $order === data_get($locked->meta, 'razorpay.order_id')
                    && ! data_get($locked->meta, 'finance_refund_request')
                    && ! DB::table('coin_transactions')->where('reference_type', 'talk_payment')->where('reference_id', $id)
                        ->where('type', 'purchase')->exists(), 409, 'The checkout status changed. Reopen the transaction to check eligibility.');
                $previous = $locked->status;
                $meta = $locked->meta ?? [];
                $meta['finance_refund_request'] = [
                    'request_id' => $requestId, 'payment_id' => $gatewayId, 'actor' => $actor->email, 'reason' => $reason,
                ];
                $locked->update(['meta' => $meta, 'status' => 'refund_pending']);
                $this->audit($actor, 'refund_reserved', $reason, $locked->user_id, $id,
                    ['status' => $previous], ['status' => 'refund_pending'], $requestId);
            });
        }
        try {
            $response = $gateway->refundPayment($gatewayId, $paise, $requestId);
            if (empty($response['id']) || ($response['payment_id'] ?? null) !== $gatewayId
                || (int) ($response['amount'] ?? -1) !== $paise) throw new \RuntimeException('Unexpected refund response.');
        } catch (Throwable $error) {
            $this->audit($actor, 'refund_needs_review', $reason, $payment->user_id, $id, null, ['requestId' => $requestId]);
            return response()->json(['message' => 'Refund confirmation is pending. Reopen this transaction and retry the same refund request.'], 502);
        }
        DB::transaction(function () use ($id, $response, $actor, $reason, $requestId) {
            $locked = TalkPayment::query()->lockForUpdate()->findOrFail($id);
            $meta = $locked->meta ?? [];
            if (data_get($meta, 'finance_refund_request.request_id') !== $requestId
                || data_get($meta, 'finance_refund_request.gateway_refund_id')) return;
            $meta['finance_refund_request']['gateway_refund_id'] = $response['id'];
            $meta['finance_refund_request']['gateway_status'] = $response['status'] ?? null;
            if (($response['status'] ?? '') === 'processed') {
                $meta['finance_gateway']['refundedPaise'] = (int) $response['amount'];
                $locked->status = 'refunded';
            }
            $locked->meta = $meta;
            $locked->save();
            $this->audit($actor, 'refund_submitted', $reason, $locked->user_id, $id, null, [
                'gatewayRefundId' => $response['id'], 'status' => $response['status'] ?? null,
            ]);
        });
        return $this->payment($request, $id);
    }

    private function actor(Request $request): AdminAccount
    {
        $email = (string) $request->attributes->get('admin_email');
        abort_unless(AdminAccount::isSuperAdmin($email), 403, 'A super admin session is required.');
        return AdminAccount::forLogin($email) ?? abort(403);
    }

    private function reason(Request $request): string
    {
        return $request->validate(['reason' => 'required|string|min:5|max:500'])['reason'];
    }

    private function audit(AdminAccount $actor, string $action, string $reason, ?int $user, ?int $payment,
        ?array $before = null, ?array $after = null, ?string $requestId = null): int
    {
        return DB::table('wallet_finance_audits')->insertGetId([
            'admin_account_id' => $actor->id, 'actor_email' => $actor->email,
            'action' => $action, 'user_id' => $user, 'payment_id' => $payment,
            'request_id' => $requestId, 'reason' => $reason, 'created_at' => now(),
            'before' => $before === null ? null : json_encode($before),
            'after' => $after === null ? null : json_encode($after),
        ]);
    }

    private function history(string $column, int $id)
    {
        return DB::table('wallet_finance_audits')->where($column, $id)->latest('id')->limit(30)
            ->get(['id', 'admin_account_id', 'actor_email', 'action', 'reason', 'before', 'after', 'created_at']);
    }

    private function filters(Request $request): array
    {
        return $request->validate([
            'tab' => 'nullable|in:overview,recharges,spending,wallets,refunds,reconciliation,ledger',
            'period' => 'nullable|in:today,yesterday,week,month30,this_month,last_month,custom,all',
            'from' => 'required_if:period,custom|nullable|date_format:Y-m-d',
            'to' => 'required_if:period,custom|nullable|date_format:Y-m-d|after_or_equal:from',
            'q' => 'nullable|string|max:120', 'user_id' => 'nullable|integer|min:1',
            'status' => 'nullable|in:paid,pending,processing,failed,cancelled,refunded,partially_refunded,refund_pending',
            'credit' => 'nullable|in:credited,not_credited', 'provider' => 'nullable|in:razorpay,cashfree',
            'method' => 'nullable|string|max:40', 'min' => 'nullable|numeric|min:0', 'max' => 'nullable|numeric|min:0',
            'recipient' => 'nullable|string|max:100', 'category' => 'nullable|string|regex:/^[a-z_]+$/|max:32',
            'sort' => 'nullable|in:latest,oldest,highest,lowest,spending,balance', 'page' => 'nullable|integer|min:1',
        ]);
    }

    private function present(object $row, string $tab): array
    {
        $name = ($row->display_name ?? null) ?: ($row->name ?? null);
        $phone = empty($row->phone) ? null : trim(($row->phone_code ?? '').' '.$row->phone);
        if ($tab === 'wallets') {
            return [
                'userId' => $row->id, 'name' => $name, 'email' => $row->email,
                'phone' => $phone, 'status' => $row->status,
                'balance' => (float) $row->coins, 'periodSpending' => (float) $row->period_spending,
            ];
        }
        $meta = json_decode($row->meta ?? '{}', true) ?: [];
        if (in_array($tab, ['spending', 'ledger'], true)) {
            $amount = (float) $row->amount;
            $recipient = $row->recipient_id ?? null;
            $billing = is_array($meta['billingPolicy'] ?? null) ? $meta['billingPolicy'] : null;
            $estimate = Finance::earningParts($amount, $row->type, $row->recipient_gender ?? null, $meta);
            return [
                'id' => (int) $row->id, 'userId' => (int) $row->user_id, 'name' => $name, 'email' => $row->email ?? null,
                'recipientId' => $recipient, 'recipient' => ($row->recipient_display_name ?? null) ?: ($row->recipient_name ?? null),
                'type' => $row->type, 'amount' => $amount, 'balanceBefore' => round((float) $row->balance_after - $amount, 2),
                'randomMatch' => (bool) ($row->random_match ?? false),
                'balanceAfter' => (float) $row->balance_after, 'seconds' => $meta['durationSeconds'] ?? null,
                'quantity' => in_array($row->type, ['message', 'message_image', 'message_voice'], true) ? 1 : null,
                'ratePerMinute' => $meta['ratePerMin'] ?? null,
                'recipientEarningsEstimate' => $estimate['woman'] ?? null, 'commissionEstimate' => $estimate['admin'] ?? null,
                'earningsBasis' => $estimate ? ($billing ? 'Recorded billing policy' : 'Current billing policy estimate') : null,
                'status' => $row->call_status ?? 'posted', 'referenceType' => $row->reference_type,
                'referenceId' => $row->reference_id, 'createdAt' => Finance::ist($row->created_at),
            ];
        }
        $gateway = $meta['finance_gateway'] ?? [];
        $refund = $gateway['refundedPaise'] ?? null;
        $amount = (float) $row->actual_amount;
        $status = $refund > 0 ? ($refund >= round($amount * 100) ? 'refunded' : 'partially_refunded') : $row->status;
        return [
            'id' => (int) $row->id, 'userId' => (int) $row->user_id, 'name' => $name, 'email' => $row->email,
            'phone' => $phone, 'amount' => $amount, 'provider' => $meta['provider'] ?? null,
            'method' => $gateway['method'] ?? null,
            'orderId' => data_get($meta, 'razorpay.order_id') ?? data_get($meta, 'cashfree.order_id'),
            'paymentId' => $gateway['payment_id'] ?? data_get($meta, 'razorpay.payment_id') ?? data_get($meta, 'cashfree_webhook.cf_payment_id'),
            'status' => $status === 'canceled' ? 'cancelled' : $status,
            'walletCredit' => $row->credited ? 'credited' : ($status === 'paid' ? 'credit_pending' : 'not_credited'),
            'balance' => (float) $row->coins, 'todaySpending' => (float) $row->today_spending,
            'lifetimeSpending' => (float) $row->lifetime_spending,
            'createdAt' => Finance::ist($row->created_at), 'lastTransaction' => Finance::ist($row->last_transaction),
            'completedAt' => data_get($meta, 'razorpay.settled_at') ?? data_get($meta, 'cashfree.settled_at'),
            'refundedAmount' => $refund !== null ? $refund / 100 : null,
            'gatewayFee' => isset($gateway['feePaise']) ? $gateway['feePaise'] / 100 : null,
            'gatewayTax' => isset($gateway['taxPaise']) ? $gateway['taxPaise'] / 100 : null,
            'settlementAmount' => $gateway['netSettlementInr'] ?? null,
            'settlementStatus' => $gateway['settlementStatus'] ?? null,
            'settlementDate' => $gateway['settlementAt'] ?? null,
            'gateway' => $gateway ?: null,
            'failure' => $gateway['failure'] ?? data_get($meta, 'razorpay_webhook.failure'),
            'refundRequestId' => data_get($meta, 'finance_refund_request.request_id'),
            'gatewayRefundId' => data_get($meta, 'finance_refund_request.gateway_refund_id'),
        ];
    }

    private function memberPayload(int $id): array
    {
        $member = User::findOrFail($id);
        $payments = Finance::payments()->where('p.user_id', $id);
        $paid = (clone $payments)->where('p.status', 'paid');
        $amount = Finance::amount();
        $summary = (clone $paid)->selectRaw("COUNT(*) AS count, COALESCE(SUM($amount),0) AS total")->first();
        $last = (clone $paid)->latest('p.updated_at')->latest('p.id')->selectRaw("$amount AS value, p.updated_at")->first();
        $debits = Finance::spending()->where('t.user_id', $id);
        $today = Finance::range();
        return [
            'id' => $member->id, 'name' => $member->display_name ?: $member->name, 'email' => $member->email,
            'phone' => $member->phone ? trim($member->phone_code.' '.$member->phone) : null,
            'photo' => $member->toCardArray(true)['photos'][0] ?? null,
            'status' => $member->status, 'verified' => (bool) $member->verified, 'online' => $member->isCurrentlyOnline(),
            'registeredAt' => $member->created_at?->tz(Finance::TZ)->toIso8601String(), 'balance' => (float) $member->coins,
            'todayRecharge' => Finance::total(Finance::within(clone $paid, 'p.updated_at', $today)),
            'lifetimeRecharge' => (float) $summary->total,
            'todaySpending' => -(float) Finance::within(clone $debits, 't.created_at', $today)->sum('t.amount'),
            'lifetimeSpending' => -(float) $debits->sum('t.amount'),
            'refundsRecorded' => (float) (clone $payments)->selectRaw('SUM('.Finance::refunds().') AS value')->first()->value / 100,
            'adjustments' => (float) DB::table('coin_transactions')->where('user_id', $id)->where('type', 'adjust')->sum('amount'),
            'bonusesCredited' => (float) DB::table('coin_transactions')->where('user_id', $id)->whereIn('type', ['bonus', 'promotion'])->where('amount', '>', 0)->sum('amount'),
            'lastRecharge' => $last ? (float) $last->value : null, 'lastRechargeAt' => $last ? Finance::ist($last->updated_at) : null,
            'successfulRecharges' => (int) $summary->count,
            'failedRecharges' => (clone $payments)->where('p.status', 'failed')->count(),
            'averageRecharge' => $summary->count ? round((float) $summary->total / $summary->count, 2) : null,
        ];
    }
}
