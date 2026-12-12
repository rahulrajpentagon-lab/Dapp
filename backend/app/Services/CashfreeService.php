<?php

namespace App\Services;

use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class CashfreeService
{
    public function enabled(): bool
    {
        return filled(config('services.cashfree.app_id'))
            && filled(config('services.cashfree.secret_key'));
    }

    public function environment(): string
    {
        $env = strtolower((string) config('services.cashfree.env', 'sandbox'));

        return $env === 'production' ? 'production' : 'sandbox';
    }

    public function baseUrl(): string
    {
        return $this->environment() === 'production'
            ? 'https://api.cashfree.com/pg'
            : 'https://sandbox.cashfree.com/pg';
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

    public function verifyWebhookSignature(string $timestamp, string $rawBody, string $signature): bool
    {
        $secret = (string) config('services.cashfree.secret_key');
        if ($secret === '' || $timestamp === '' || $signature === '') {
            return false;
        }

        $expected = base64_encode(hash_hmac('sha256', $timestamp.$rawBody, $secret, true));

        return hash_equals($expected, $signature);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function request(string $method, string $path, array $payload = []): array
    {
        if (! $this->enabled()) {
            throw new RuntimeException('Cashfree is not configured.');
        }

        $headers = [
            'x-client-id' => (string) config('services.cashfree.app_id'),
            'x-client-secret' => (string) config('services.cashfree.secret_key'),
            'x-api-version' => (string) config('services.cashfree.api_version', '2023-08-01'),
            'Accept' => 'application/json',
        ];

        try {
            $pending = Http::withHeaders($headers)->timeout(30)->acceptJson();
            $response = strtoupper($method) === 'GET'
                ? $pending->get($this->baseUrl().$path)
                : $pending->post($this->baseUrl().$path, $payload);

            if ($response->failed()) {
                $message = $response->json('message')
                    ?? $response->json('message.message')
                    ?? $response->body()
                    ?: 'Cashfree request failed.';
                throw new RuntimeException(is_string($message) ? $message : 'Cashfree request failed.', $response->status());
            }

            /** @var array<string, mixed> $json */
            $json = $response->json() ?? [];

            return $json;
        } catch (RequestException $e) {
            throw new RuntimeException('Cashfree network error: '.$e->getMessage(), previous: $e);
        }
    }
}
