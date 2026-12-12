<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\CoinTransaction;
use App\Models\TalkPayment;
use App\Models\User;
use App\Services\CashfreeService;
use App\Services\RazorpayService;
use App\Support\CoinBilling;
use App\Support\TalkAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Throwable;

class TalkPlanController extends Controller
{
    public const COIN_PACKS_CACHE_KEY = 'talk_coin_packs_v1';

    public function __construct(
        private readonly RazorpayService $razorpay,
        private readonly CashfreeService $cashfree,
    ) {}

    /** Coin packs from admin-managed recharge offers (fallback: 4 default tiers). */
    public static function coinPacks(): array
    {
        return Cache::remember(self::COIN_PACKS_CACHE_KEY, 120, function () {
            $rates = CoinBilling::rates();
            $msgCoins = max(1, (float) $rates['messageCoins']);
            $packs = [];
            foreach (CoinBilling::purchaseOffers(true) as $offer) {
                $coins = (float) $offer['coins'];
                $price = (float) $offer['priceInr'];
                $packs[] = [
                    'key' => $offer['key'],
                    'coins' => $coins,
                    'price' => $price,
                    'currency' => 'INR',
                    'label' => $offer['label'] ?: ((int) $coins).' wallet credits',
                    'badge' => $offer['badge'] ?? null,
                    'hint' => '₹'.$price.' · ≈ '.round($coins / $msgCoins).' messages',
                ];
            }
            if (! $packs) {
                foreach (CoinBilling::defaultPurchaseOffers() as $offer) {
                    $coins = (float) $offer['coins'];
                    $price = (float) $offer['priceInr'];
                    $packs[] = [
                        'key' => $offer['key'],
                        'coins' => $coins,
                        'price' => $price,
                        'currency' => 'INR',
                        'label' => $offer['label'],
                        'badge' => $offer['badge'] ?? null,
                        'hint' => '₹'.$price.' · ≈ '.round($coins / $msgCoins).' messages',
                    ];
                }
            }

            return $packs;
        });
    }

    public static function forgetCoinPacksCache(): void
    {
        Cache::forget(self::COIN_PACKS_CACHE_KEY);
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $rates = CoinBilling::rates();
        $packs = self::coinPacks();
        $balance = CoinBilling::balance($user);
        $isMan = CoinBilling::isMan($user);
        $access = [
            'chat' => ! $isMan || $balance + 0.0001 >= (float) $rates['messageCoins'],
            'call' => ! $isMan || $balance + 0.0001 >= (float) $rates['audioCoinsPerSec'] * 10,
            'video' => ! $isMan || $balance + 0.0001 >= (float) $rates['videoOpenCoinsPerSec'] * 10,
        ];

        [$provider, $environment] = $this->activeProvider();

        return response()->json([
            'rates' => $rates,
            'balance' => $balance,
            'coinPacks' => $packs,
            'talkPlans' => [
                ['key' => 'chat', 'label' => 'Message · '.$rates['messageCoins'].' wallet credits', 'price' => (int) $rates['messagePriceInr']],
                ['key' => 'audio', 'label' => 'Audio · '.$rates['audioCoinsPerMin'].' wallet credits/min', 'price' => (int) $rates['audioPricePerMinInr']],
                ['key' => 'video-open', 'label' => 'Video · '.$rates['videoOpenCoinsPerMin'].' wallet credits/min', 'price' => (int) $rates['videoOpenPricePerMinInr']],
            ],
            'purchasedPlans' => TalkAccess::purchasedPlans($user),
            'access' => $access,
            'payments' => [
                'provider' => $provider,
                'environment' => $environment,
            ],
        ]);
    }

    /**
     * Start a coin purchase.
     * Prefer Razorpay when configured, else Cashfree, else demo (if allowed).
     */
    public function purchase(Request $request)
    {
        $packs = collect(self::coinPacks())->keyBy('key');
        $validator = Validator::make($request->all(), [
            'pack' => 'nullable|string',
            'plan' => 'nullable|string',
            'coins' => 'nullable|integer|min:1|max:100000',
            'demo' => 'nullable|boolean',
            'returnPath' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Choose a wallet recharge option.', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $pack = $this->resolvePack($request, $packs);
        if (! $pack) {
            return response()->json(['message' => 'Choose a wallet recharge option.'], 422);
        }

        $coins = (float) $pack['coins'];
        $price = round((float) $pack['price'], 2);
        $wantDemo = (bool) $request->boolean('demo');
        $allowDemo = (bool) config('services.razorpay.allow_demo', false);
        [$provider] = $this->activeProvider();

        if ($provider === 'demo' || ($wantDemo && $allowDemo)) {
            if ($provider !== 'demo' && $wantDemo && ! $allowDemo) {
                return response()->json(['message' => 'Demo checkout is disabled. Pay with Razorpay.'], 422);
            }

            return $this->completeDemoPurchase($user, $pack, $coins, $price);
        }

        if ($provider === 'razorpay') {
            return $this->startRazorpayPurchase($request, $user, $pack, $coins, $price);
        }

        return $this->startCashfreePurchase($request, $user, $pack, $coins, $price);
    }

    public function rechargeHistory(Request $request)
    {
        $recharges = TalkPayment::query()->where('user_id', $request->user()->id)
            ->where('meta->type', 'coin_purchase')
            ->addSelect(['wallet_credited' => CoinTransaction::query()->selectRaw('1')
                ->whereColumn('reference_id', 'talk_payments.id')
                ->where('reference_type', 'talk_payment')->where('type', 'purchase')->limit(1)])
            ->latest('id')->limit(20)->get()->map(fn (TalkPayment $payment) => [
                'id' => $payment->id,
                'amount' => (float) data_get($payment->meta, 'priceInr', $payment->amount),
                'currency' => $payment->currency,
                'status' => match ($payment->status) {
                    'paid' => $payment->wallet_credited || $payment->demo ? 'successful' : 'processing',
                    'processing', 'refund_pending' => 'processing',
                    'refunded', 'partially_refunded' => $payment->status,
                    'failed', 'cancelled', 'canceled' => 'failed',
                    default => 'pending',
                },
                'walletCredited' => (bool) $payment->wallet_credited,
                'createdAt' => $payment->created_at?->toIso8601String(),
            ]);

        return response()->json(['recharges' => $recharges]);
    }

    /** Confirm a gateway order and credit coins when paid. */
    public function confirm(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'orderId' => 'required|string|max:120',
            'razorpay_order_id' => 'nullable|string|max:120',
            'razorpay_payment_id' => 'nullable|string|max:120',
            'razorpay_signature' => 'nullable|string|max:255',
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Missing order id.', 'errors' => $validator->errors()], 422);
        }

        $orderId = (string) $request->input('orderId');
        $payment = $this->findPaymentByOrderId($orderId);
        if (! $payment || (int) $payment->user_id !== (int) $request->user()->id) {
            return response()->json(['message' => 'Payment not found.'], 404);
        }

        $provider = (string) ($payment->meta['provider'] ?? '');

        try {
            if ($provider === 'razorpay') {
                if ($request->filled('razorpay_payment_id') && ! $request->filled('razorpay_signature')) {
                    return response()->json(['message' => 'Payment signature required.'], 422);
                }
                $result = $this->settleFromRazorpayOrder(
                    $payment,
                    (string) ($request->input('razorpay_order_id') ?: ($payment->meta['razorpay']['order_id'] ?? $orderId)),
                    (string) $request->input('razorpay_payment_id', ''),
                    (string) $request->input('razorpay_signature', ''),
                );
                $providerName = 'razorpay';
            } else {
                $result = $this->settleFromCashfreeOrder($payment, $orderId);
                $providerName = 'cashfree';
            }
        } catch (Throwable $e) {
            Log::warning('payment confirm failed', [
                'order' => $orderId,
                'provider' => $provider,
                'error' => $e->getMessage(),
            ]);

            return response()->json(['message' => 'Could not verify payment yet. If money was deducted, wallet credits will appear shortly.'], 502);
        }

        $user = $request->user()->fresh();
        $payment->refresh();
        $walletCredited = $this->rechargeLedger($payment)->exists();

        return response()->json([
            'walletCredited' => $walletCredited,
            'message' => $result['credited']
                ? 'Wallet credits added to your wallet.'
                : ($walletCredited
                    ? 'Wallet credits already credited.'
                    : 'Your wallet will update automatically once payment is confirmed.'),
            'demo' => false,
            'provider' => $providerName,
            'status' => $walletCredited || $payment->status !== 'paid' ? $payment->status : 'processing',
            'orderStatus' => $result['orderStatus'],
            'credited' => $result['credited'],
            'coinsAdded' => $result['coinsAdded'],
            'price' => (float) ($payment->meta['priceInr'] ?? $payment->amount),
            'balance' => CoinBilling::balance($user),
            'paymentId' => $payment->id,
            'orderId' => $orderId,
            'user' => $user->toProfileArray(),
            'rates' => CoinBilling::rates(),
        ]);
    }

    /** Cashfree notify_url webhook (no auth). */
    public function webhook(Request $request)
    {
        $raw = $request->getContent();
        $signature = (string) $request->header('x-webhook-signature', '');
        $timestamp = (string) $request->header('x-webhook-timestamp', '');

        if (! $this->cashfree->verifyWebhookSignature($timestamp, $raw, $signature)) {
            Log::warning('cashfree webhook signature failed');

            return response()->json(['message' => 'Invalid signature'], 400);
        }

        $payload = json_decode($raw, true);
        if (! is_array($payload)) {
            return response()->json(['message' => 'Bad payload'], 400);
        }

        $type = (string) ($payload['type'] ?? '');
        $orderId = (string) data_get($payload, 'data.order.order_id', '');
        $paymentStatus = strtoupper((string) data_get($payload, 'data.payment.payment_status', ''));

        if ($orderId === '') {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $payment = $this->findPaymentByOrderId($orderId);
        if (! $payment) {
            Log::info('cashfree webhook unknown order', ['order' => $orderId, 'type' => $type]);

            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $successTypes = ['PAYMENT_SUCCESS_WEBHOOK', 'PAYMENT_SUCCESS', 'PAYMENT_CHARGES_WEBHOOK'];
        if (in_array($type, $successTypes, true) || $paymentStatus === 'SUCCESS') {
            try {
                $this->settleFromCashfreeOrder($payment, $orderId, $payload);
            } catch (Throwable $e) {
                Log::error('cashfree webhook settle failed', [
                    'order' => $orderId,
                    'error' => $e->getMessage(),
                ]);

                return response()->json(['message' => 'Settle failed'], 500);
            }
        } elseif (in_array($type, ['PAYMENT_FAILED_WEBHOOK', 'PAYMENT_FAILED', 'PAYMENT_USER_DROPPED_WEBHOOK'], true)
            || in_array($paymentStatus, ['FAILED', 'USER_DROPPED', 'CANCELLED'], true)) {
            DB::transaction(function () use ($payment, $type, $paymentStatus, $payload) {
                $locked = TalkPayment::query()->lockForUpdate()->findOrFail($payment->id);
                if ($locked->status !== 'pending') return;
                $meta = $locked->meta ?? [];
                $meta['cashfree_webhook'] = [
                    'type' => $type,
                    'payment_status' => $paymentStatus,
                ];
                $locked->update(['status' => $paymentStatus === 'CANCELLED' ? 'cancelled' : 'failed', 'meta' => $meta]);
            });
        }

        return response()->json(['ok' => true]);
    }

    /** Razorpay webhook (payment.captured / order.paid). */
    public function razorpayWebhook(Request $request)
    {
        $raw = $request->getContent();
        $signature = (string) $request->header('X-Razorpay-Signature', '');
        if (! $this->razorpay->verifyWebhookSignature($raw, $signature)) {
            Log::warning('razorpay webhook signature failed');

            return response()->json(['message' => 'Invalid signature'], 400);
        }

        $payload = json_decode($raw, true);
        if (! is_array($payload)) {
            return response()->json(['message' => 'Bad payload'], 400);
        }

        $event = (string) ($payload['event'] ?? '');
        if ($event === 'refund.processed') {
            $paymentId = (string) data_get($payload, 'payload.refund.entity.payment_id', '');
            if ($paymentId === '') return response()->json(['ok' => true, 'ignored' => true]);
            try {
                $gatewayPayment = $this->razorpay->getPayment($paymentId);
                $orderId = (string) ($gatewayPayment['order_id'] ?? '');
                $payment = $orderId !== '' ? $this->findPaymentByOrderId($orderId) : null;
                if ($payment && ($gatewayPayment['id'] ?? null) === $paymentId) {
                    $this->recordRazorpayRefund($payment, $gatewayPayment);
                }
            } catch (Throwable $error) {
                Log::warning('Could not reconcile Razorpay refund event', ['exception' => get_class($error)]);
                return response()->json(['message' => 'Refund reconciliation failed'], 502);
            }
            return response()->json(['ok' => true]);
        }
        $paymentEntity = data_get($payload, 'payload.payment.entity');
        $orderEntity = data_get($payload, 'payload.order.entity');

        $rzOrderId = (string) (
            data_get($paymentEntity, 'order_id')
            ?: data_get($orderEntity, 'id')
            ?: ''
        );
        $rzPaymentId = (string) data_get($paymentEntity, 'id', '');
        $receipt = (string) (
            data_get($orderEntity, 'receipt')
            ?: data_get($paymentEntity, 'notes.receipt')
            ?: ''
        );

        $payment = null;
        if ($rzOrderId !== '') {
            $payment = $this->findPaymentByOrderId($rzOrderId);
        }
        if (! $payment && $receipt !== '') {
            $payment = $this->findPaymentByOrderId($receipt);
        }

        if (! $payment) {
            Log::info('razorpay webhook unknown order', [
                'event' => $event,
                'order' => $rzOrderId,
                'receipt' => $receipt,
            ]);

            return response()->json(['ok' => true, 'ignored' => true]);
        }

        if (in_array($event, ['payment.captured', 'order.paid', 'payment.authorized'], true)) {
            try {
                $this->settleFromRazorpayOrder($payment, $rzOrderId !== '' ? $rzOrderId : (string) ($payment->meta['razorpay']['order_id'] ?? ''), $rzPaymentId, '');
            } catch (Throwable $e) {
                Log::error('razorpay webhook settle failed', [
                    'order' => $rzOrderId,
                    'error' => $e->getMessage(),
                ]);

                return response()->json(['message' => 'Settle failed'], 500);
            }
        } elseif ($event === 'payment.failed') {
            DB::transaction(function () use ($payment, $event, $rzOrderId, $rzPaymentId, $paymentEntity) {
                $locked = TalkPayment::query()->lockForUpdate()->findOrFail($payment->id);
                if ($locked->status !== 'pending' || $rzOrderId !== data_get($locked->meta, 'razorpay.order_id')) return;
                $meta = $locked->meta ?? [];
                $meta['razorpay_webhook'] = [
                    'event' => $event, 'payment_id' => $rzPaymentId,
                    'failure' => data_get($paymentEntity, 'error_description'),
                ];
                $locked->update(['status' => 'failed', 'meta' => $meta]);
            });
        }

        return response()->json(['ok' => true]);
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function activeProvider(): array
    {
        if ($this->razorpay->enabled()) {
            return ['razorpay', $this->razorpay->environment()];
        }
        if ($this->cashfree->enabled()) {
            return ['cashfree', $this->cashfree->environment()];
        }

        return ['demo', 'demo'];
    }

    /**
     * @param  array<string, mixed>  $pack
     */
    private function startRazorpayPurchase(Request $request, User $user, array $pack, float $coins, float $price)
    {
        $payment = TalkPayment::create([
            'user_id' => $user->id,
            'plan_key' => $pack['key'],
            'amount' => (int) round($price),
            'currency' => 'INR',
            'demo' => false,
            'status' => 'pending',
            'meta' => [
                'type' => 'coin_purchase',
                'coins' => $coins,
                'label' => $pack['label'] ?? null,
                'priceInr' => $price,
                'provider' => 'razorpay',
                'source' => 'razorpay_checkout',
            ],
        ]);

        $receipt = 'ixoya_'.$payment->id.'_'.bin2hex(random_bytes(4));
        $amountPaise = (int) round($price * 100);
        if ($amountPaise < 100) {
            $payment->status = 'failed';
            $payment->save();

            return response()->json(['message' => 'Minimum payable amount is ₹1.'], 422);
        }

        $site = rtrim((string) config('app.url'), '/');
        $returnPath = (string) $request->input('returnPath', '/app/pay');
        if ($returnPath === '' || $returnPath[0] !== '/') {
            $returnPath = '/app/pay';
        }
        $returnUrl = $site.$returnPath.(str_contains($returnPath, '?') ? '&' : '?').'rzp_order='.rawurlencode($receipt);

        try {
            $order = $this->razorpay->createOrder([
                'amount' => $amountPaise,
                'currency' => 'INR',
                'receipt' => $receipt,
                'notes' => [
                    'payment_id' => (string) $payment->id,
                    'pack' => (string) $pack['key'],
                    'coins' => (string) ((int) $coins),
                    'receipt' => $receipt,
                ],
            ]);
        } catch (Throwable $e) {
            $payment->status = 'failed';
            $payment->meta = array_merge($payment->meta ?? [], [
                'error' => $e->getMessage(),
            ]);
            $payment->save();
            Log::error('razorpay create order failed', [
                'payment' => $payment->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Could not start payment. Try again in a moment.',
            ], 502);
        }

        $rzOrderId = (string) ($order['id'] ?? '');
        if ($rzOrderId === '') {
            $payment->status = 'failed';
            $payment->save();

            return response()->json(['message' => 'Payment order missing from gateway.'], 502);
        }

        $meta = $payment->meta ?? [];
        $meta['razorpay'] = [
            'receipt' => $receipt,
            'order_id' => $rzOrderId,
            'amount_paise' => $amountPaise,
            'environment' => $this->razorpay->environment(),
        ];
        $payment->meta = $meta;
        $payment->save();

        $checkoutUrl = $site.'/checkout/razorpay'
            .'?key_id='.rawurlencode($this->razorpay->keyId())
            .'&order_id='.rawurlencode($rzOrderId)
            .'&receipt='.rawurlencode($receipt)
            .'&amount='.rawurlencode((string) $amountPaise)
            .'&name='.rawurlencode('Ixoya')
            .'&description='.rawurlencode('Ixoya wallet recharge · '.($pack['label'] ?? $pack['key']))
            .'&prefill_name='.rawurlencode((string) ($user->display_name ?: $user->name ?: 'Ixoya member'))
            .'&prefill_email='.rawurlencode((string) ($user->email ?: ''))
            .'&return_url='.rawurlencode($returnUrl);

        return response()->json([
            'message' => 'Continue to Razorpay checkout.',
            'demo' => false,
            'provider' => 'razorpay',
            'environment' => $this->razorpay->environment(),
            'paymentId' => $payment->id,
            'orderId' => $receipt,
            'razorpayOrderId' => $rzOrderId,
            'razorpayKeyId' => $this->razorpay->keyId(),
            'amountPaise' => $amountPaise,
            'currency' => 'INR',
            'checkoutUrl' => $checkoutUrl,
            'price' => $price,
            'coins' => $coins,
            'status' => 'pending',
            'customer' => [
                'name' => (string) ($user->display_name ?: $user->name ?: 'Ixoya member'),
                'email' => (string) ($user->email ?: ''),
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $pack
     */
    private function startCashfreePurchase(Request $request, User $user, array $pack, float $coins, float $price)
    {
        $payment = TalkPayment::create([
            'user_id' => $user->id,
            'plan_key' => $pack['key'],
            'amount' => (int) round($price),
            'currency' => 'INR',
            'demo' => false,
            'status' => 'pending',
            'meta' => [
                'type' => 'coin_purchase',
                'coins' => $coins,
                'label' => $pack['label'] ?? null,
                'priceInr' => $price,
                'provider' => 'cashfree',
                'source' => 'cashfree_checkout',
            ],
        ]);

        $orderId = 'ixoya_'.$payment->id.'_'.bin2hex(random_bytes(4));
        $site = rtrim((string) config('app.url'), '/');
        $returnPath = (string) $request->input('returnPath', '/app/pay');
        if ($returnPath === '' || $returnPath[0] !== '/') {
            $returnPath = '/app/pay';
        }
        $returnUrl = $site.$returnPath.(str_contains($returnPath, '?') ? '&' : '?').'cf_order={order_id}';
        $notifyUrl = $site.'/api/webhooks/cashfree';

        $phone = preg_replace('/\D+/', '', (string) ($user->phone ?: ''));
        if (strlen($phone) < 10) {
            $phone = '9999999999';
        } elseif (strlen($phone) > 10) {
            $phone = substr($phone, -10);
        }

        try {
            $order = $this->cashfree->createOrder([
                'order_id' => $orderId,
                'order_amount' => $price,
                'order_currency' => 'INR',
                'order_note' => 'Ixoya wallet recharge · '.$pack['label'],
                'customer_details' => [
                    'customer_id' => 'user_'.$user->id,
                    'customer_name' => (string) ($user->display_name ?: $user->name ?: 'Ixoya member'),
                    'customer_email' => (string) ($user->email ?: 'member@ixoya.com'),
                    'customer_phone' => $phone,
                ],
                'order_meta' => [
                    'return_url' => $returnUrl,
                    'notify_url' => $notifyUrl,
                ],
                'order_tags' => [
                    'payment_id' => (string) $payment->id,
                    'pack' => (string) $pack['key'],
                    'checkout_context' => ((int) $coins).' Ixoya wallet recharge',
                ],
            ]);
        } catch (Throwable $e) {
            $payment->status = 'failed';
            $payment->meta = array_merge($payment->meta ?? [], [
                'error' => $e->getMessage(),
            ]);
            $payment->save();
            Log::error('cashfree create order failed', [
                'payment' => $payment->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Could not start payment. Try again in a moment.',
            ], 502);
        }

        $sessionId = (string) ($order['payment_session_id'] ?? '');
        if ($sessionId === '') {
            $payment->status = 'failed';
            $payment->save();

            return response()->json(['message' => 'Payment session missing from gateway.'], 502);
        }

        $meta = $payment->meta ?? [];
        $meta['cashfree'] = [
            'order_id' => $orderId,
            'cf_order_id' => $order['cf_order_id'] ?? null,
            'payment_session_id' => $sessionId,
            'environment' => $this->cashfree->environment(),
        ];
        $payment->meta = $meta;
        $payment->save();

        $checkoutUrl = $site.'/checkout/cashfree?order_id='.rawurlencode($orderId)
            .'&payment_session_id='.rawurlencode($sessionId)
            .'&env='.rawurlencode($this->cashfree->environment());

        return response()->json([
            'message' => 'Continue to Cashfree checkout.',
            'demo' => false,
            'provider' => 'cashfree',
            'environment' => $this->cashfree->environment(),
            'paymentId' => $payment->id,
            'orderId' => $orderId,
            'paymentSessionId' => $sessionId,
            'checkoutUrl' => $checkoutUrl,
            'price' => $price,
            'coins' => $coins,
            'status' => 'pending',
        ]);
    }

    /**
     * @param  \Illuminate\Support\Collection<string, array<string, mixed>>  $packs
     * @return array<string, mixed>|null
     */
    private function resolvePack(Request $request, $packs): ?array
    {
        $packKey = (string) ($request->input('pack') ?: $request->input('plan') ?: '');
        $pack = $packs->get($packKey);

        if (! $pack && $request->filled('coins')) {
            $rates = CoinBilling::rates();
            $coins = (int) $request->input('coins');
            $rpc = max(0.0001, (float) $rates['rupeesPerCoin']);
            $price = round($coins * $rpc, 2);
            $pack = [
                'key' => 'custom_'.$coins,
                'coins' => $coins,
                'price' => max(0.01, $price),
                'label' => $coins.' wallet credits',
            ];
        }

        return $pack ?: null;
    }

    /**
     * @param  array<string, mixed>  $pack
     */
    private function completeDemoPurchase(User $user, array $pack, float $coins, float $price)
    {
        $payment = TalkPayment::create([
            'user_id' => $user->id,
            'plan_key' => $pack['key'],
            'amount' => (int) round($price),
            'currency' => 'INR',
            'demo' => true,
            'status' => 'paid',
            'meta' => [
                'type' => 'coin_purchase',
                'coins' => $coins,
                'label' => $pack['label'] ?? null,
                'priceInr' => $price,
                'source' => 'demo_checkout',
            ],
        ]);

        CoinBilling::credit($user, $coins, 'purchase', [
            'pack' => $pack['key'],
            'priceInr' => $price,
            'demo' => true,
        ], 'talk_payment', $payment->id);

        $user = $user->fresh();

        return response()->json([
            'message' => 'Wallet credits added to your wallet.',
            'demo' => true,
            'provider' => 'demo',
            'coinsAdded' => $coins,
            'price' => $price,
            'balance' => CoinBilling::balance($user),
            'paymentId' => $payment->id,
            'user' => $user->toProfileArray(),
            'rates' => CoinBilling::rates(),
            'status' => 'paid',
            'credited' => true,
        ]);
    }

    private function findPaymentByOrderId(string $orderId): ?TalkPayment
    {
        $byRazorpay = TalkPayment::query()
            ->where(function ($q) use ($orderId) {
                $q->where('meta->razorpay->order_id', $orderId)
                    ->orWhere('meta->razorpay->receipt', $orderId);
            })
            ->latest('id')
            ->first();
        if ($byRazorpay) {
            return $byRazorpay;
        }

        return TalkPayment::query()
            ->where('meta->cashfree->order_id', $orderId)
            ->latest('id')
            ->first();
    }

    /**
     * @return array{credited: bool, coinsAdded: float, orderStatus: string}
     */
    private function settleFromRazorpayOrder(
        TalkPayment $payment,
        string $rzOrderId,
        string $rzPaymentId = '',
        string $signature = '',
    ): array {
        $recordedOrder = (string) data_get($payment->meta, 'razorpay.order_id', '');
        $rzOrderId = $rzOrderId ?: $recordedOrder;
        if ($recordedOrder === '' || $rzOrderId !== $recordedOrder) {
            throw new \RuntimeException('Razorpay order does not match the recorded checkout.');
        }

        if ($signature !== '' && $rzPaymentId !== '') {
            if (! $this->razorpay->verifyPaymentSignature($rzOrderId, $rzPaymentId, $signature)) {
                throw new \RuntimeException('Invalid Razorpay payment signature.');
            }
        }

        if ($rzPaymentId !== '') {
            $paidPayment = $this->razorpay->getPayment($rzPaymentId);
            if (($paidPayment['id'] ?? null) !== $rzPaymentId) throw new \RuntimeException('Razorpay payment mismatch.');
        } else {
            $order = $this->razorpay->getOrder($rzOrderId);
            $orderStatus = strtoupper((string) ($order['status'] ?? ''));
            if ($orderStatus !== 'PAID') {
                return [
                    'credited' => false,
                    'coinsAdded' => 0.0,
                    'orderStatus' => $orderStatus !== '' ? $orderStatus : 'UNKNOWN',
                ];
            }
            $paidPayment = collect($this->razorpay->getOrderPayments($rzOrderId))
                ->first(fn ($attempt) => ($attempt['status'] ?? null) === 'captured') ?? [];
            if (! $paidPayment) return ['credited' => false, 'coinsAdded' => 0.0, 'orderStatus' => 'PROCESSING'];
        }

        return $this->reconcileCapturedRazorpayPayment($payment, $rzOrderId, $paidPayment);
    }

    public function recordRazorpayRefund(TalkPayment $payment, array $gatewayPayment): void
    {
        DB::transaction(function () use ($payment, $gatewayPayment) {
            $locked = TalkPayment::query()->lockForUpdate()->findOrFail($payment->id);
            $meta = $locked->meta ?? [];
            $amount = (int) round(((float) ($meta['priceInr'] ?? $locked->amount)) * 100);
            $refund = (int) ($gatewayPayment['amount_refunded'] ?? 0);
            $paymentId = (string) ($gatewayPayment['id'] ?? '');
            $known = data_get($meta, 'razorpay.payment_id') ?: data_get($meta, 'finance_refund_request.payment_id');
            if ($locked->demo || $paymentId === '' || ($known && $known !== $paymentId)
                || !data_get($meta, 'razorpay.order_id') || data_get($meta, 'razorpay.order_id') !== ($gatewayPayment['order_id'] ?? null)
                || $locked->currency !== ($gatewayPayment['currency'] ?? null)
                || $amount !== (int) ($gatewayPayment['amount'] ?? -1) || $refund <= 0 || $refund > $amount) return;
            if ($refund <= (int) data_get($meta, 'finance_gateway.refundedPaise', 0)) return;
            $meta['finance_gateway'] = array_merge($meta['finance_gateway'] ?? [], [
                'payment_id' => $paymentId, 'status' => $gatewayPayment['status'] ?? null,
                'method' => $gatewayPayment['method'] ?? null, 'feePaise' => $gatewayPayment['fee'] ?? null,
                'taxPaise' => $gatewayPayment['tax'] ?? null, 'refundedPaise' => $refund,
                'refundCheckedAt' => now()->toIso8601String(),
            ]);
            $values = ['meta' => json_encode($meta)];
            if ($locked->status === 'refund_pending' && $refund === $amount) $values['status'] = 'refunded';
            DB::table('talk_payments')->where('id', $locked->id)->update($values);
            Log::info('Razorpay refund reconciled', ['payment_id' => $locked->id, 'refunded_paise' => $refund]);
        });
    }

    /** Called only with a payment fetched from Razorpay by this application. */
    public function reconcileCapturedRazorpayPayment(TalkPayment $payment, string $rzOrderId, array $gatewayPayment): array
    {
        $status = strtoupper((string) ($gatewayPayment['status'] ?? 'UNKNOWN'));
        if ($status !== 'CAPTURED' || (int) ($gatewayPayment['amount_refunded'] ?? 0) > 0) {
            return ['credited' => false, 'coinsAdded' => 0.0, 'orderStatus' => $status];
        }
        return DB::transaction(function () use ($payment, $rzOrderId, $gatewayPayment, $status) {
            /** @var TalkPayment $locked */
            $locked = TalkPayment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            $coins = (float) ($locked->meta['coins'] ?? 0);
            $price = (float) ($locked->meta['priceInr'] ?? $locked->amount);
            $rzPaymentId = (string) ($gatewayPayment['id'] ?? '');
            if ($locked->demo || $locked->currency !== 'INR' || data_get($locked->meta, 'provider') !== 'razorpay'
                || $coins <= 0 || $price <= 0 || $rzPaymentId === '' || $rzOrderId !== data_get($locked->meta, 'razorpay.order_id')
                || (data_get($locked->meta, 'razorpay.payment_id') && data_get($locked->meta, 'razorpay.payment_id') !== $rzPaymentId)
                || $rzOrderId !== ($gatewayPayment['order_id'] ?? null)
                || (isset($gatewayPayment['notes']['payment_id']) && (string) $gatewayPayment['notes']['payment_id'] !== (string) $locked->id)
                || $locked->currency !== ($gatewayPayment['currency'] ?? null)
                || (int) round($price * 100) !== (int) ($gatewayPayment['amount'] ?? -1)) {
                throw new \RuntimeException('Captured payment does not match the recorded recharge.');
            }
            if (! in_array($locked->status, ['pending', 'failed', 'processing', 'paid'], true)
                || $this->rechargeLedger($locked)->exists()) {
                return [
                    'credited' => false,
                    'coinsAdded' => $coins,
                    'orderStatus' => $status,
                ];
            }
            if (TalkPayment::query()->where('id', '!=', $locked->id)
                ->where('meta->razorpay->payment_id', $rzPaymentId)->exists()) {
                throw new \RuntimeException('Captured payment has already been applied.');
            }
            $claimed = DB::table('wallet_razorpay_captures')->insertOrIgnore([
                'gateway_payment_id' => $rzPaymentId,
                'talk_payment_id' => $locked->id,
                'created_at' => now(),
            ]);
            if ($claimed !== 1) throw new \RuntimeException('Captured payment is already reserved.');

            $meta = $locked->meta ?? [];
            $meta['razorpay'] = array_merge($meta['razorpay'] ?? [], [
                'order_id' => $rzOrderId,
                'payment_id' => $rzPaymentId !== '' ? $rzPaymentId : ($meta['razorpay']['payment_id'] ?? null),
                'order_status' => $status,
                'settled_at' => now()->toIso8601String(),
            ]);

            $locked->status = 'paid';
            $locked->demo = false;
            $locked->meta = $meta;
            $locked->save();

            $user = User::query()->whereKey($locked->user_id)->lockForUpdate()->firstOrFail();
            CoinBilling::credit($user, $coins, 'purchase', [
                'pack' => $locked->plan_key,
                'priceInr' => $price,
                'demo' => false,
                'provider' => 'razorpay',
                'order_id' => $rzOrderId,
                'payment_id' => $rzPaymentId,
            ], 'talk_payment', $locked->id);
            $notice = AppNotification::create([
                'user_id' => $user->id, 'type' => 'wallet_recharge', 'title' => 'Wallet recharge successful',
                'body' => 'Your recharge has been credited to your Ixoya wallet.', 'href' => '/app/pay', 'is_read' => false,
            ]);
            DB::afterCommit(function () use ($user, $notice) {
                Cache::forget('admin_recharge_wallet_balance');
                $push = fn () => \App\Services\ExpoPushService::sendToUser($user, $notice->title, $notice->body, [
                    'type' => 'wallet_recharge', 'href' => '/app/pay',
                ]);
                if (app()->runningInConsole() && ! app()->runningUnitTests()) $push();
                else defer($push);
            });
            Log::info('Razorpay wallet recharge credited', [
                'recharge_id' => $locked->id, 'order_id' => $rzOrderId, 'payment_id' => $rzPaymentId,
            ]);

            return [
                'credited' => true,
                'coinsAdded' => $coins,
                'orderStatus' => $status,
            ];
        }, 3);
    }

    private function rechargeLedger(TalkPayment $payment)
    {
        return CoinTransaction::query()->where('reference_type', 'talk_payment')
            ->where('reference_id', $payment->id)->where('type', 'purchase');
    }

    /**
     * @param  array<string, mixed>|null  $webhookPayload
     * @return array{credited: bool, coinsAdded: float, orderStatus: string}
     */
    private function settleFromCashfreeOrder(TalkPayment $payment, string $orderId, ?array $webhookPayload = null): array
    {
        $order = $this->cashfree->getOrder($orderId);
        $orderStatus = strtoupper((string) ($order['order_status'] ?? ''));
        $paidStatuses = ['PAID', 'SUCCESS'];

        if (! in_array($orderStatus, $paidStatuses, true)) {
            return [
                'credited' => false,
                'coinsAdded' => 0.0,
                'orderStatus' => $orderStatus !== '' ? $orderStatus : 'UNKNOWN',
            ];
        }

        return DB::transaction(function () use ($payment, $order, $orderId, $orderStatus, $webhookPayload) {
            /** @var TalkPayment $locked */
            $locked = TalkPayment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            $coins = (float) ($locked->meta['coins'] ?? 0);
            $price = (float) ($locked->meta['priceInr'] ?? $locked->amount);

            if ($locked->status === 'paid') {
                return [
                    'credited' => false,
                    'coinsAdded' => $coins,
                    'orderStatus' => $orderStatus,
                ];
            }

            $meta = $locked->meta ?? [];
            $meta['cashfree'] = array_merge($meta['cashfree'] ?? [], [
                'order_id' => $orderId,
                'cf_order_id' => $order['cf_order_id'] ?? ($meta['cashfree']['cf_order_id'] ?? null),
                'order_status' => $orderStatus,
                'settled_at' => now()->toIso8601String(),
            ]);
            if ($webhookPayload) {
                $meta['cashfree_webhook'] = [
                    'type' => $webhookPayload['type'] ?? null,
                    'payment_status' => data_get($webhookPayload, 'data.payment.payment_status'),
                    'cf_payment_id' => data_get($webhookPayload, 'data.payment.cf_payment_id'),
                ];
            }

            $locked->status = 'paid';
            $locked->demo = false;
            $locked->meta = $meta;
            $locked->save();

            $user = User::query()->whereKey($locked->user_id)->lockForUpdate()->firstOrFail();
            CoinBilling::credit($user, $coins, 'purchase', [
                'pack' => $locked->plan_key,
                'priceInr' => $price,
                'demo' => false,
                'provider' => 'cashfree',
                'order_id' => $orderId,
            ], 'talk_payment', $locked->id);

            return [
                'credited' => true,
                'coinsAdded' => $coins,
                'orderStatus' => $orderStatus,
            ];
        });
    }
}
