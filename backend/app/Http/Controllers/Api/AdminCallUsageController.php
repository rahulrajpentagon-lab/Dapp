<?php

namespace App\Http\Controllers\Api;

use App\Models\CallSession;
use App\Models\CoinTransaction;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class AdminCallUsageController
{
    public function records(Request $request)
    {
        $filters = $request->validate([
            'kind' => 'nullable|in:audio,video',
            'status' => 'nullable|in:started,connected,ended,missed',
            'from' => 'nullable|date_format:Y-m-d',
            'to' => ['nullable', 'date_format:Y-m-d', ...($request->filled('from') ? ['after_or_equal:from'] : [])],
            'session' => 'nullable|integer|min:1',
            'page' => 'nullable|integer|min:1',
        ]);
        $calls = CallSession::query()->select([
            'id', 'caller_id', 'callee_id', 'kind', 'status', 'started_at',
            'duration_seconds', 'billed_seconds', 'coins_charged',
        ]);
        foreach (['kind', 'status'] as $field) {
            if (isset($filters[$field])) {
                $calls->where($field, $filters[$field]);
            }
        }
        if (isset($filters['session'])) {
            $calls->whereKey($filters['session']);
        }
        if (isset($filters['from'])) {
            $calls->where('started_at', '>=', Carbon::parse($filters['from'], 'UTC'));
        }
        if (isset($filters['to'])) {
            $calls->where('started_at', '<', Carbon::parse($filters['to'], 'UTC')->addDay());
        }

        $page = $calls->latest('id')->paginate(25);
        $debits = CoinTransaction::query()->where('reference_type', 'call_session')
            ->whereIn('reference_id', $page->getCollection()->modelKeys())
            ->where('amount', '<', 0)
            ->selectRaw('reference_id, SUM(-amount) as coins')->groupBy('reference_id')->pluck('coins', 'reference_id');

        $page->through(function (CallSession $call) use ($debits) {
            $coins = round((float) ($debits[$call->id] ?? 0), 2);
            $counter = round((float) $call->coins_charged, 2);

            return [
                'id' => $call->id, 'callerId' => $call->caller_id, 'calleeId' => $call->callee_id,
                'kind' => $call->kind, 'status' => $call->status, 'startedAt' => $call->started_at?->toIso8601String(),
                'durationSeconds' => (int) $call->duration_seconds, 'billedSeconds' => (int) $call->billed_seconds,
                'sessionCoins' => $counter, 'ledgerCoins' => $coins, 'differenceCoins' => round($coins - $counter, 2),
            ];
        });

        return response()->json($page)->header('Cache-Control', 'private, no-store');
    }

    public function __invoke()
    {
        $today = now('UTC');
        $start = $today->copy()->startOfMonth();
        $period = $start->toDateString();
        $calls = CallSession::query()
            ->where('started_at', '>=', $start)
            ->where('started_at', '<=', $today)
            ->where('duration_seconds', '>', 0)
            ->whereIn('kind', ['audio', 'video'])
            ->selectRaw('kind, COUNT(*) as calls, SUM(duration_seconds) as seconds')
            ->groupBy('kind')
            ->get()
            ->keyBy('kind');

        $usage = [];
        foreach (['audio', 'video'] as $kind) {
            $usage[$kind] = [
                'calls' => (int) ($calls[$kind]->calls ?? 0),
                'seconds' => (int) ($calls[$kind]->seconds ?? 0),
            ];
        }

        return response()->json([
            'from' => $period,
            'through' => $today->toDateString(),
            'calls' => $usage,
            'agora' => $this->agoraUsage($period, $today->toDateString()),
        ])->header('Cache-Control', 'private, no-store');
    }

    private function agoraUsage(string $from, string $through): array
    {
        $config = config('calling.agora');
        $project = trim((string) ($config['project_id'] ?? ''));
        $customerId = trim((string) ($config['customer_id'] ?? ''));
        $secret = trim((string) ($config['customer_secret'] ?? ''));
        if ($project === '' || $customerId === '' || $secret === '') {
            return ['status' => 'unconfigured'];
        }

        $key = 'admin_agora_usage_v1:'.hash('sha256', $project.'|'.$from.'|'.$through);
        $usage = Cache::remember($key, now()->addMinutes(5), function () use ($project, $customerId, $secret, $from, $through) {
            try {
                $response = Http::acceptJson()
                    ->withBasicAuth($customerId, $secret)
                    ->withoutRedirecting()
                    ->connectTimeout(3)
                    ->timeout(7)
                    ->get('https://api.agora.io/dev/v3/usage', [
                        'project_id' => $project,
                        'from_date' => $from,
                        'to_date' => $through,
                        'business' => 'default',
                    ]);
            } catch (ConnectionException) {
                return ['status' => 'unavailable'];
            }

            $days = $response->json('usages');
            if (! $response->ok() || ! is_array($days)) {
                return ['status' => 'unavailable'];
            }

            $audio = 0;
            $video = 0;
            $videoFields = ['durationVideo1080P', 'durationVideo2K', 'durationVideo4K', 'durationVideoHd', 'durationVideoHdp'];
            foreach ($days as $day) {
                $daily = $day['usage'] ?? null;
                if (! is_array($daily) || ! is_numeric($daily['durationAudioAll'] ?? null)) {
                    return ['status' => 'unavailable'];
                }
                $audio += (int) $daily['durationAudioAll'];
                foreach ($videoFields as $field) {
                    $video += (int) ($daily[$field] ?? 0);
                }
            }

            return ['status' => 'available', 'audioSeconds' => $audio, 'videoSeconds' => $video];
        });

        $allowance = $config['project_allowance_minutes'] ?? null;
        if ($usage['status'] === 'available' && is_numeric($allowance) && $allowance > 0) {
            $usage['remainingSeconds'] = max(0, (int) ($allowance * 60) - $usage['audioSeconds'] - $usage['videoSeconds']);
        }

        return $usage;
    }
}
