<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\PhotoPrivacyService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class MediaController extends Controller
{
    public function __construct(private PhotoPrivacyService $privacy)
    {
    }

    /**
     * Stream a clear original photo.
     * Access: valid temporary signed URL, or authenticated owner (Bearer).
     * Public viewers never receive these URLs — only masked card photos.
     */
    public function ownerPhoto(Request $request, int $userId, int $index)
    {
        $viewer = $request->user('sanctum') ?: Auth::guard('sanctum')->user();
        $isOwner = $viewer && (int) $viewer->id === (int) $userId;
        $signedOk = $request->hasValidSignature();

        if (! $signedOk && ! $isOwner) {
            abort(403, 'This photo is private.');
        }

        $owner = User::findOrFail($userId);
        if (! isset($owner->photos[$index])) {
            abort(404);
        }

        $response = $this->privacy->streamOwnerPhoto($owner, $index);
        $response->headers->set('Cache-Control', 'private, max-age=3600');
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        return $response;
    }
}
