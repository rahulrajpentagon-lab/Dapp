<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\CoinBilling;
use Illuminate\Http\JsonResponse;

class PublicCoinSettingsController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $rates = CoinBilling::rates();

        return response()->json([
            'lowBalance' => $rates['lowBalance'] ?? CoinBilling::lowBalanceSettings(),
            'lowCoinThreshold' => $rates['lowCoinThreshold'] ?? CoinBilling::lowCoinThreshold(),
            'rupeesPerCoin' => $rates['rupeesPerCoin'] ?? 1,
        ]);
    }
}
