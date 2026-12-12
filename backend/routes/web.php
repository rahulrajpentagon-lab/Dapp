<?php

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\PublicPolicyController;
use App\Http\Controllers\SpaController;

/** APK install probe — 404 when file missing (do not fall through to SPA HTML). */
Route::get('/downloads/ixoya.apk', function () {
    $path = public_path('downloads/ixoya.apk');
    if (! File::exists($path)) {
        return response()->json([
            'ok' => false,
            'message' => 'Android APK is not uploaded yet.',
        ], 404);
    }

    return response()->file($path, [
        'Content-Type' => 'application/vnd.android.package-archive',
        'Content-Disposition' => 'inline; filename="ixoya.apk"',
    ]);
});

Route::get('/install/android-status', function () {
    $path = public_path('downloads/ixoya.apk');
    $exists = File::exists($path);

    return response()->json([
        'ok' => $exists,
        'apkUrl' => $exists ? url('/downloads/ixoya.apk') : null,
        'bytes' => $exists ? File::size($path) : 0,
    ]);
});

Route::get('/', static fn () => response()->view('home')
    ->header('Cache-Control', 'no-store'))->name('home');
Route::get('/index.html', static fn () => redirect()->route('home', [], 301));

// Public, server-rendered information is available without a member account or JavaScript.
foreach (['about', 'contact', 'pricing', 'terms', 'privacy', 'refund', 'payment', 'earnings', 'safety', 'child-safety', 'guidelines', 'grievance', 'delete-account'] as $page) {
    Route::get('/'.$page, [PublicPolicyController::class, 'show'])
        ->defaults('page', $page)->name('public.policy.'.$page);
}
Route::get('/policies/footer', static fn () => response()->view('partials.policy-footer')
    ->header('Cache-Control', 'no-store, max-age=0'));
Route::get('/admin/child-safety', static fn () => response()->view('admin.child-safety')
    ->header('Cache-Control', 'private, no-store')
    ->header('X-Robots-Tag', 'noindex, nofollow'));
foreach ([
    'about-us' => 'about', 'contact-us' => 'contact', 'support' => 'contact',
    'terms-and-conditions' => 'terms', 'privacy-policy' => 'privacy',
    'refund-policy' => 'refund', 'refund-cancellation-policy' => 'refund',
    'cancellation-refund-policy' => 'refund', 'payment-policy' => 'payment',
    'safety-guidelines' => 'safety', 'account-deletion' => 'delete-account',
] as $alias => $target) {
    Route::redirect('/'.$alias, '/'.$target, 301);
}

/** Hosted-checkout launchers (web + mobile WebBrowser). */
Route::view('/checkout/cashfree', 'cashfree-checkout')->name('cashfree.checkout');
Route::view('/checkout/razorpay', 'razorpay-checkout')->name('razorpay.checkout');

/*
| SPA + API on the same domain.
| Built website files live in public/ (index.html, assets/…).
| Unknown non-file routes fall through to the React router.
*/
// Canonical admin URL when a hosting setup exposes Laravel's public/ folder.
Route::get('/public/admin/{path?}', static function (Request $request, ?string $path = null) {
    $destination = '/admin'.($path ? '/'.ltrim($path, '/') : '');
    $query = $request->getQueryString();

    return redirect($destination.($query ? '?'.$query : ''), 301);
})->where('path', '.*');

Route::get('/{any}', SpaController::class)->where('any', '^(?!api).*$');
