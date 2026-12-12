<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\LocalLoginCode;
use App\Models\OtpCode;
use App\Models\User;
use App\Support\Background;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

class AuthController extends Controller
{
    public function requestOtp(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email|max:255',
            'purpose' => 'nullable|in:login,register',
            'otpLength' => 'sometimes|integer|in:4',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Enter a valid email.', 'errors' => $validator->errors()], 422);
        }

        $email = strtolower(trim((string) $request->email));
        $purpose = (string) $request->input('purpose', 'login');
        // Always mint a fresh code so each resend is a new email (not the fixed DEMO_OTP).
        // Older Play builds expect six digits. Updated builds explicitly request four.
        $legacyAndroid = $request->header('X-Ixoya-Client') === 'android' && ! $request->has('otpLength');
        $code = $legacyAndroid
            ? (string) random_int(100000, 999999)
            : str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);

        $localCode = LocalLoginCode::forEmail($email, 'member');
        $code = $localCode ?? $code;

        try {
            // Invalidate every prior unused code for this email so only the latest works.
            OtpCode::where('email', $email)->whereNull('consumed_at')
                ->where(fn ($query) => $query->whereNull('purpose')->orWhere('purpose', '!=', 'admin'))
                ->delete();

            $row = OtpCode::create([
                'email' => $email,
                'code' => $code,
                'purpose' => $purpose,
                'expires_at' => Carbon::now()->addMinutes(15),
            ]);
        } catch (\Throwable $e) {
            Log::error('OTP store failed', ['email' => $email, 'error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Could not save verification code. Check database connection.',
                'stored' => false,
                'mailed' => false,
                'error' => config('app.debug') ? $e->getMessage() : null,
            ], 500);
        }

        if ($localCode !== null) {
            return response()->json(['message' => 'Local verification code is ready.', 'email' => $email, 'localCodeReady' => true]);
        }

        $mailed = false;
        $mailer = (string) config('mail.default');

        // "log" mailer never reaches an inbox — treat as not mailed for UX.
        if ($mailer === 'log' || $mailer === 'array') {
            Log::warning('OTP mail skipped (non-delivery mailer)', [
                'email' => $email,
                'mailer' => $mailer,
                'otp_id' => $row->id,
            ]);
        } else {
            // Shared hosting disables exec(), so send in this request when a background process cannot start.
            $mailed = Background::artisan('otp:send '.$row->id);
            if (! $mailed) {
                Log::warning('OTP mail was not delivered', ['email' => $email, 'otp_id' => $row->id]);
            }
        }

        $payload = [
            'message' => $mailed
                ? 'A new email code has been sent. Use the latest code.'
                : 'Could not send email. Check mail settings or try again.',
            'email' => $email,
            'mailed' => $mailed,
            'stored' => true,
            'resent' => true,
        ];

        if (! $mailed) {
            $payload['message'] = 'Could not deliver the verification email. Please retry or contact support.';
        }

        return response()->json($payload);
    }

    public function verifyOtp(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email',
            'code' => ['required', 'string', 'regex:/^(?:[0-9]{4}|[0-9]{6})$/D'],
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid code.', 'errors' => $validator->errors()], 422);
        }

        $email = strtolower(trim((string) $request->email));
        $code = preg_replace('/\D/', '', (string) $request->code);
        $demo = $this->demoOtp();
        $attemptKey = 'member-code:'.hash('sha256', $email.'|'.$request->ip());
        $emailAttemptKey = 'member-code-email:'.hash('sha256', $email);
        if (RateLimiter::tooManyAttempts($attemptKey, 5) || RateLimiter::tooManyAttempts($emailAttemptKey, 8)) {
            $retryIn = max(RateLimiter::availableIn($attemptKey), RateLimiter::availableIn($emailAttemptKey));
            return response()->json(['message' => 'Too many attempts. Please try again in '.$retryIn.' seconds.'], 429);
        }
        RateLimiter::hit($attemptKey, 300);
        RateLimiter::hit($emailAttemptKey, 300);
        $knownUser = User::where('email', $email)->first();
        // Pepper the short reusable code before hashing to protect against offline guessing.
        $secret = hash_hmac('sha256', $code, (string) config('app.key'));
        $legacyCode = strlen($code) === 6;
        $savedCodeMatched = $legacyCode && $knownUser && $knownUser->email_verified_at
            && $knownUser->registration_code_hash
            && Hash::check($secret, $knownUser->registration_code_hash);

        // Prefer an unused, unexpired member code. Never accept purpose=admin here.
        $otp = OtpCode::where('email', $email)
            ->whereNull('consumed_at')
            ->where(function ($q) {
                $q->whereNull('purpose')->orWhere('purpose', '!=', 'admin');
            })
            ->latest('id')
            ->first();

        $matched = $otp && (string) $otp->code === (string) $code;
        if ($matched && $otp->expires_at && $otp->expires_at->isPast()) {
            $matched = false;
            $otp = null;
        }
        if (! $matched && $legacyCode) {
            $otp = OtpCode::where('email', $email)
                ->where('code', $code)
                ->whereNotNull('consumed_at')
                ->where(function ($q) {
                    $q->whereNull('purpose')->orWhere('purpose', '!=', 'admin');
                })
                ->where('consumed_at', '>=', now()->subMinutes(45))
                ->latest('id')
                ->first();
            $matched = (bool) $otp;
        }

        // Allow configured demo OTP even if row missing / mail never arrived.
        if (! $savedCodeMatched && ! $matched && $demo !== '' && hash_equals($demo, (string) $code)) {
            $otp = OtpCode::create([
                'email' => $email,
                'code' => $demo,
                'purpose' => 'login',
                'expires_at' => Carbon::now()->addMinutes(15),
                'consumed_at' => now(),
            ]);
            $matched = true;
        }

        if (! $savedCodeMatched && (! $matched || ! $otp)) {
            return response()->json(['message' => 'That code is incorrect or expired.'], 422);
        }

        if (! $savedCodeMatched && $otp->consumed_at === null) {
            if (! OtpCode::whereKey($otp->id)->whereNull('consumed_at')->update(['consumed_at' => now()])) {
                return response()->json(['message' => 'That code has already been used. Request a new code.'], 422);
            }
        }

        $user = User::firstOrCreate(
            ['email' => $email],
            [
                'name' => strstr($email, '@', true) ?: 'Member',
                'display_name' => strstr($email, '@', true) ?: 'Member',
                'email_verified_at' => now(),
                'online' => false,
                'last_active' => 'Offline',
                'settings' => [
                    'showVerified' => true,
                    'hideEmail' => true,
                    'hidePhone' => true,
                    'showCity' => true,
                    'discovery' => 'visible',
                    'location' => 'city',
                    'chatPerm' => 'matches',
                    'voice' => true,
                    'video' => false,
                    'maskPublic' => false,
                    'maskStrength' => 72,
                    'notifications' => [
                        'likes' => true,
                        'matches' => true,
                        'messages' => true,
                        'verification' => true,
                        'calls' => true,
                        'payouts' => true,
                    ],
                ],
            ]
        );

        $user->refresh();
        if (! $user->email_verified_at) {
            $user->email_verified_at = now();
            $user->save();
        }

        if ($user->status !== 'active') {
            return response()->json(['message' => 'This account is not active. Contact support.'], 403);
        }
        RateLimiter::clear($attemptKey);
        RateLimiter::clear($emailAttemptKey);
        $user->touchPresence();
        $token = $user->createToken('mobile')->plainTextToken;

        return response()->json([
            'message' => 'Signed in.',
            'token' => $token,
            'user' => $user->fresh()->toProfileArray(),
            'registrationComplete' => (bool) $user->registration_complete,
        ]);
    }

    public function me(Request $request)
    {
        // Presence is refreshed by TouchUserPresence after the response.
        return response()->json([
            'user' => $request->user()->toProfileArray(),
        ]);
    }

    public function presence(Request $request)
    {
        $user = $request->user();
        $user->touchPresence();

        return response()->json([
            'ok' => true,
            'online' => true,
            'lastSeenAt' => optional($user->fresh()->last_seen_at)?->toIso8601String(),
        ]);
    }

    public function logout(Request $request)
    {
        $user = $request->user();
        // Force offline after middleware may have refreshed presence on this request.
        $user->markOffline('Offline');
        $user->currentAccessToken()?->delete();

        return response()->json(['message' => 'Signed out.']);
    }

    private function demoOtp(): string
    {
        $demo = preg_replace('/\D/', '', (string) config('app.demo_otp', ''));

        return strlen($demo) === 6 ? $demo : '';
    }
}
