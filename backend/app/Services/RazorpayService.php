<?php

namespace App\Services;

use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class RazorpayService
{
    public function enabled(): bool
    {
        return filled(config('services.razorpay.key_id'))
            && filled(config('services.razorpay.key_secret'));
    }

    public function keyId(): string
    {
        return (string) config('services.razorpay.key_id');
    }

    public function environment(): string
    {
        $key = $this->keyId();

        return str_starts_with($key, 'rzp_live_') ? 'production' : 'sandbox';
    }

    public function payoutsEnabled(): bool
    {
        return (bool) config('services.razorpayx.enabled')
            && filled(config('services.razorpayx.account_number'))
            && filled(config('services.razorpayx.key_id'))
            && filled(config('services.razorpayx.key_secret'))
            && filled(config('services.razorpayx.webhook_secret'));
    }

    public function verifyRazorpayXWebhookSignature(string $rawBody, string $signature): bool
    {
        $secret = (string) config('services.razorpayx.webhook_secret');
        if ($secret === '' || $rawBody === '' || $signature === '') {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $rawBody, $secret), $signature);
    }

    /**
     * Create a RazorpayX bank payout using the composite API.
     * The supplied idempotency key must be reused for retries of the same request.
     *
     * @param  array<string, mixed>  $bank
     * @param  array<string, mixed>  $contact
     * @return array<string, mixed>
     */
    public function createBankPayout(int $amountPaise, string $idempotencyKey, array $bank, array $contact, string $referenceId): array
    {
        if (! $this->payoutsEnabled()) {
            throw new RuntimeException('RazorpayX payouts are not configured.', 503);
        }

        $payload = [
            'account_number' => (string) config('services.razorpayx.account_number'),
            'amount' => $amountPaise,
            'currency' => 'INR',
            'mode' => (string) config('services.razorpayx.mode', 'NEFT'),
            'purpose' => 'payout',
            'queue_if_low_balance' => false,
            'reference_id' => substr($referenceId, 0, 40),
            'narration' => 'Ixoya earnings',
            'fund_account' => [
                'account_type' => 'bank_account',
                'bank_account' => [
                    'name' => $bank['name'],
                    'ifsc' => strtoupper($bank['ifsc']),
                    'account_number' => $bank['account_number'],
                ],
                'contact' => [
                    'name' => $contact['name'],
                    'email' => $contact['email'],
                    'type' => 'customer',
                    'reference_id' => substr($referenceId, 0, 40),
                ],
            ],
            'notes' => ['source' => 'ixoya_female_earnings', 'reference' => substr($referenceId, 0, 40)],
        ];
        if (filled($contact['phone'] ?? null)) {
            $payload['fund_account']['contact']['contact'] = $contact['phone'];
        }

        try {
            $response = Http::withBasicAuth(
                (string) config('services.razorpayx.key_id'),
                (string) config('services.razorpayx.key_secret')
            )
                ->withHeaders(['X-Payout-Idempotency' => $idempotencyKey])
                ->timeout(30)
                ->acceptJson()
                ->asJson()
                ->post('https://api.razorpay.com/v1/payouts', $payload);
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            throw new RuntimeException('RazorpayX payout request outcome is unknown; reconcile before retrying.', 0, $e);
        } catch (RequestException $e) {
            throw new RuntimeException('RazorpayX payout request outcome is unknown; reconcile before retrying.', 0, $e);
        }

        if ($response->failed()) {
            $message = $response->json('error.description')
                ?? $response->json('error.reason')
                ?? 'RazorpayX payout request failed.';
            $status = $response->status();
            throw new RuntimeException(is_string($message) ? $message : 'RazorpayX payout request failed.', $status);
        }

        return $response->json() ?? [];
    }

    /** @return array<string, mixed> */
    public function getRazorpayXPayout(string $payoutId): array
    {
        if (! $this->payoutsEnabled()) {
            throw new RuntimeException('RazorpayX payouts are not configured.', 503);
        }

        try {
            $response = Http::withBasicAuth(
                (string) config('services.razorpayx.key_id'),
                (string) config('services.razorpayx.key_secret')
            )
                ->timeout(20)
                ->acceptJson()
                ->get('https://api.razorpay.com/v1/payouts/'.rawurlencode($payoutId));
        } catch (\Throwable $e) {
            throw new RuntimeException('Could not retrieve payout status from RazorpayX.', 0, $e);
        }

        if ($response->failed()) {
            $message = $response->json('error.description') ?? 'RazorpayX status request failed.';
            throw new RuntimeException(is_string($message) ? $message : 'RazorpayX status request failed.', $response->status());
        }

        return $response->json() ?? [];
    }

    /** @return array<string, mixed> */
    public function getRazorpayXBankingBalances(): array
    {
        $keyId = (string) config('services.razorpayx.key_id');
        $keySecret = (string) config('services.razorpayx.key_secret');
        if ($keyId === '' || $keySecret === '') {
            throw new RuntimeException('RazorpayX balance credentials are not configured. Add RAZORPAYX_KEY_ID and RAZORPAYX_KEY_SECRET.');
        }

        try {
            $response = Http::withBasicAuth($keyId, $keySecret)
                ->timeout(10)
                ->acceptJson()
                ->get('https://api.razorpay.com/v1/banking_balances', ['count' => 100]);
        } catch (\Throwable $e) {
            throw new RuntimeException('Could not reach RazorpayX balance API.', 0, $e);
        }

        if ($response->failed()) {
            $description = $response->json('error.description')
                ?? $response->json('error.reason')
                ?? 'RazorpayX account balance is unavailable.';
            $message = is_string($description) && $description !== ''
                ? $description
                : 'RazorpayX account balance is unavailable.';
            if ($response->status() === 400 && str_contains(strtolower($message), 'prohibited')) {
                $message = 'RazorpayX Current Account / banking is not enabled for these API keys. Activate RazorpayX in the Razorpay dashboard, then set RAZORPAYX_ACCOUNT_NUMBER and RAZORPAYX_* credentials.';
            }
            throw new RuntimeException($message, $response->status());
        }

        return $response->json() ?? [];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function createOrder(array $payload): array
    {
        return $this->request('POST', '/orders', $payload);
    }

    /**
     * @return array<string, mixed>
     */
    public function getOrder(string $orderId): array
    {
        return $this->request('GET', '/orders/'.rawurlencode($orderId));
    }

    /**
     * @return array<string, mixed>
     */
    public function getPayment(string $paymentId): array
    {
        return $this->request('GET', '/payments/'.rawurlencode($paymentId));
    }

    public function getOrderPayments(string $orderId): array
    {
        return $this->request('GET', '/orders/'.rawurlencode($orderId).'/payments')['items'] ?? [];
    }

    public function refundPayment(string $paymentId, int $paise, string $requestId): array
    {
        return $this->request('POST', '/payments/'.rawurlencode($paymentId).'/refund', [
            'amount' => $paise,
        ], ['X-Refund-Idempotency' => $requestId]);
    }

    public function verifyPaymentSignature(string $orderId, string $paymentId, string $signature): bool
    {
        $secret = (string) config('services.razorpay.key_secret');
        if ($secret === '' || $orderId === '' || $paymentId === '' || $signature === '') {
            return false;
        }

        $expected = hash_hmac('sha256', $orderId.'|'.$paymentId, $secret);

        return hash_equals($expected, $signature);
    }

    public function verifyWebhookSignature(string $rawBody, string $signature): bool
    {
        $secret = (string) config('services.razorpay.webhook_secret');
        if ($secret === '' || $rawBody === '' || $signature === '') {
            return false;
        }

        $expected = hash_hmac('sha256', $rawBody, $secret);

        return hash_equals($expected, $signature);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function request(string $method, string $path, array $payload = [], array $headers = []): array
    {
        if (! $this->enabled()) {
            throw new RuntimeException('Razorpay is not configured.');
        }

        try {
            $pending = Http::withBasicAuth($this->keyId(), (string) config('services.razorpay.key_secret'))
                ->timeout(30)
                ->withHeaders($headers)
                ->acceptJson();

            $response = strtoupper($method) === 'GET'
                ? $pending->get('https://api.razorpay.com/v1'.$path)
                : $pending->asJson()->post('https://api.razorpay.com/v1'.$path, $payload);

            if ($response->failed()) {
                $message = $response->json('error.description')
                    ?? $response->json('error.reason')
                    ?? $response->body()
                    ?: 'Razorpay request failed.';
                throw new RuntimeException(is_string($message) ? $message : 'Razorpay request failed.', $response->status());
            }

            /** @var array<string, mixed> $json */
            $json = $response->json() ?? [];

            return $json;
        } catch (RequestException $e) {
            throw new RuntimeException('Razorpay network error: '.$e->getMessage(), previous: $e);
        }
    }
}
