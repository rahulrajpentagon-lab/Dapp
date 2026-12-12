<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Like;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ConnectionsController extends Controller
{
    /** Profiles who liked the current user. */
    public function likes(Request $request)
    {
        $user = $request->user();

        $ids = Like::query()
            ->where('target_user_id', $user->id)
            ->orderByDesc('id')
            ->pluck('user_id');

        $profiles = User::query()
            ->whereIn('id', $ids)
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->get()
            ->sortBy(fn (User $p) => $ids->search($p->id))
            ->values()
            ->map(fn (User $p) => $p->toCardArray());

        return response()->json([
            'type' => 'likes',
            'count' => $profiles->count(),
            'profiles' => $profiles,
        ]);
    }

    /** Profiles the current user has liked. */
    public function sent(Request $request)
    {
        $user = $request->user();
        $ids = Like::query()
            ->where('user_id', $user->id)
            ->orderByDesc('id')
            ->pluck('target_user_id');

        $profiles = User::query()
            ->whereIn('id', $ids)
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->get()
            ->sortBy(fn (User $profile) => $ids->search($profile->id))
            ->values()
            ->map(fn (User $profile) => $profile->toCardArray());

        return response()->json([
            'type' => 'sent',
            'count' => $profiles->count(),
            'profiles' => $profiles,
        ]);
    }

    /** Mutual likes (matches). */
    public function matches(Request $request)
    {
        $user = $request->user();

        $ids = Like::query()
            ->where('likes.user_id', $user->id)
            ->whereExists(function ($q) use ($user) {
                $q->select(DB::raw(1))
                    ->from('likes as reciprocal')
                    ->whereColumn('reciprocal.user_id', 'likes.target_user_id')
                    ->where('reciprocal.target_user_id', $user->id);
            })
            ->orderByDesc('likes.id')
            ->pluck('likes.target_user_id');

        $myInterests = collect($user->visibleInterests())
            ->map(fn ($i) => strtolower(trim((string) $i)))
            ->filter()
            ->values()
            ->all();

        $profiles = User::query()
            ->whereIn('id', $ids)
            ->where('registration_complete', true)
            ->where('status', 'active')
            ->get()
            ->sortBy(fn (User $p) => $ids->search($p->id))
            ->values()
            ->map(function (User $p) use ($myInterests) {
                $card = $p->toCardArray(true);
                $theirs = collect($p->visibleInterests())
                    ->map(fn ($i) => strtolower(trim((string) $i)))
                    ->filter()
                    ->values()
                    ->all();
                $shared = array_values(array_intersect($myInterests, $theirs));
                $sharedLabels = collect($p->visibleInterests())
                    ->filter(fn ($i) => in_array(strtolower(trim((string) $i)), $shared, true))
                    ->values()
                    ->all();
                $card['sharedInterests'] = $sharedLabels;
                $card['interestMatchCount'] = count($shared);
                $card['matched'] = true;

                return $card;
            });

        return response()->json([
            'type' => 'matches',
            'count' => $profiles->count(),
            'profiles' => $profiles,
        ]);
    }
}
