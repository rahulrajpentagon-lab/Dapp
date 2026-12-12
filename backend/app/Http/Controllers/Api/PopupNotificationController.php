<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PopupNotification;
use App\Models\PopupNotificationDismissal;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

class PopupNotificationController extends Controller
{
    /** First eligible popup (priority desc, newest first) for the signed-in user and device. */
    public function active(Request $request): JsonResponse
    {
        $user = $request->user();
        $context = $this->deviceContext($request);
        $now = now();

        $candidates = PopupNotification::query()
            ->where('is_active', true)
            ->where(fn ($query) => $query->whereNull('status')->orWhere('status', '!=', 'draft'))
            ->where('starts_at', '<=', $now)
            ->where('ends_at', '>=', $now)
            ->orderByDesc('priority')
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        $history = PopupNotificationDismissal::query()
            ->where('user_id', $user->id)
            ->whereIn('popup_notification_id', $candidates->pluck('id'))
            ->get()
            ->keyBy('popup_notification_id');

        $items = [];
        foreach ($candidates as $popup) {
            if (! $popup->targetsUser($user, $context)) {
                continue;
            }
            if (! $popup->isUpdateNeeded($context['appVersion'])) {
                continue;
            }
            if (! $popup->isMandatoryFor($context['appVersion'])
                && $this->alreadyHandled($popup, $history->get($popup->id), $now)) {
                continue;
            }
            $items[] = $popup->toClientArray($context);
            break;
        }

        return response()->json([
            'notifications' => $items,
            'notification' => $items[0] ?? null,
        ]);
    }

    public function dismiss(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $popup = PopupNotification::query()->findOrFail($id);

        if (! $popup->targetsUser($user)) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $record = PopupNotificationDismissal::query()->firstOrCreate(
            [
                'popup_notification_id' => $popup->id,
                'user_id' => $user->id,
            ],
            ['seen_at' => now()]
        );

        if ($record->wasRecentlyCreated) {
            $popup->increment('dismissals_count');
            $popup->increment('views_count');
        } elseif ($popup->frequency !== 'once') {
            $record->forceFill(['seen_at' => now()])->save();
            $popup->increment('dismissals_count');
            $popup->increment('views_count');
        }

        return response()->json(['ok' => true]);
    }

    /** Button click analytics; also counts as "acted" for until_action popups. */
    public function click(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $popup = PopupNotification::query()->findOrFail($id);

        if (! $popup->targetsUser($user)) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $record = PopupNotificationDismissal::query()->firstOrCreate(
            [
                'popup_notification_id' => $popup->id,
                'user_id' => $user->id,
            ],
            ['seen_at' => now()]
        );
        $record->forceFill(['seen_at' => now(), 'clicked_at' => now()])->save();

        $popup->increment('clicks_count');

        return response()->json(['ok' => true, 'clicksCount' => (int) $popup->fresh()->clicks_count]);
    }

    /**
     * @return array{platform: string, appVersion: ?string}
     */
    private function deviceContext(Request $request): array
    {
        $platform = strtolower((string) ($request->query('platform')
            ?: $request->header('X-Ixoya-Client')
            ?: 'web'));
        if (! in_array($platform, ['android', 'ios', 'web'], true)) {
            $platform = 'web';
        }

        $version = $request->query('appVersion') ?: $request->header('X-Ixoya-App-Version');

        return [
            'platform' => $platform,
            'appVersion' => PopupNotification::normalizeVersion($version),
        ];
    }

    private function alreadyHandled(PopupNotification $popup, ?PopupNotificationDismissal $record, \Illuminate\Support\Carbon $now): bool
    {
        if (! $record) {
            return false;
        }

        return match ($popup->frequency) {
            'once' => true,
            'once_per_day' => $record->seen_at !== null && $record->seen_at->isSameDay($now),
            'after_hours' => $record->seen_at !== null
                && $record->seen_at->greaterThan($now->copy()->subHours(max(1, (int) $popup->frequency_value))),
            'until_action' => $record->clicked_at !== null,
            default => false,
        };
    }
}
