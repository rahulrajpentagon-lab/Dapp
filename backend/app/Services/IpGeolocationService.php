<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class IpGeolocationService
{
    /**
     * Resolve approximate place from a client IP. Never throws.
     *
     * @return array{city: string, state: ?string, country: string}|null
     */
    public function resolve(?string $ip): ?array
    {
        $ip = $this->normalizeIp($ip);
        if ($ip === null) {
            return null;
        }

        try {
            $response = Http::timeout(4)
                ->acceptJson()
                ->get("http://ip-api.com/json/{$ip}", [
                    'fields' => 'status,country,regionName,city',
                ]);

            if (! $response->ok()) {
                return null;
            }

            $payload = $response->json();
            if (($payload['status'] ?? '') !== 'success') {
                return null;
            }

            $city = trim((string) ($payload['city'] ?? ''));
            $country = trim((string) ($payload['country'] ?? ''));
            if ($city === '' || $country === '') {
                return null;
            }

            return [
                'city' => $city,
                'state' => trim((string) ($payload['regionName'] ?? '')) ?: null,
                'country' => $country,
            ];
        } catch (\Throwable $e) {
            Log::debug('IP geolocation failed', ['ip' => $ip, 'error' => $e->getMessage()]);

            return null;
        }
    }

    private function normalizeIp(?string $ip): ?string
    {
        $ip = trim((string) $ip);
        if ($ip === '' || $ip === '127.0.0.1' || $ip === '::1') {
            return null;
        }

        if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return null;
        }

        return $ip;
    }
}
