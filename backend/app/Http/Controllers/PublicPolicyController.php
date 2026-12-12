<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Api\TalkPlanController;
use App\Support\CoinBilling;
use Illuminate\Http\Response;
use Throwable;

class PublicPolicyController extends Controller
{
    public function show(string $page): Response
    {
        $documents = json_decode(file_get_contents(resource_path('content/policies.json')), true, 512, JSON_THROW_ON_ERROR);
        abort_unless(isset($documents[$page]), 404);

        $pricing = null;
        if (in_array($page, ['pricing', 'payment', 'earnings'], true)) {
            try {
                $pricing = [
                    'rates' => CoinBilling::rates(),
                    'packs' => TalkPlanController::coinPacks(),
                    'split' => CoinBilling::revenueSplit(),
                    'minimumWithdrawal' => CoinBilling::minWithdrawInr(),
                ];
            } catch (Throwable $exception) {
                report($exception);
                // Never present fallback/example prices as the current selling price.
            }
        }

        return response()->view('policies.page', [
            'page' => $page,
            'document' => $documents[$page],
            'documents' => $documents,
            'business' => config('business'),
            'pricing' => $pricing,
        ])->header('Cache-Control', 'no-store, max-age=0');
    }
}
