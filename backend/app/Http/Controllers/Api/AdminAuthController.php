<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdminAccount;
use App\Support\AdminSession;
use App\Support\ChildSafetySession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Timebox;
use Throwable;

class AdminAuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'password' => 'required|string|max:72',
        ]);
        $email = strtolower(trim($data['email']));
        $account = (new Timebox)->call(function () use ($email, $data) {
            $account = AdminAccount::forLogin($email);

            return strlen($data['password']) <= 72 && $account?->password
                && Hash::check($data['password'], $account->password) ? $account : null;
        }, 350000);

        if (! $account) {
            return response()->json(['message' => 'The email or password is incorrect.'], 401);
        }

        return response()->json([
            'message' => 'Signed in.',
            'token' => AdminSession::issue($account),
            'childSafetySession' => AdminAccount::isSuperAdmin($email) ? ChildSafetySession::issue($email) : null,
            'admin' => AdminAccount::identity($email),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function forgot(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => 'required|email|max:255']);
        $email = strtolower(trim($data['email']));

        if (AdminAccount::isSuperAdmin($email)) {
            AdminAccount::firstOrCreate(['email' => $email], ['is_owner' => true]);
        }

        $account = AdminAccount::forLogin($email);
        if ($account) {
            try {
                Password::broker('admins')->sendResetLink(
                    ['email' => $email, 'is_owner' => $account->is_owner],
                    function (AdminAccount $admin, string $token): void {
                        $url = rtrim((string) config('app.site_url'), '/').'/admin/reset-password#'
                            .http_build_query(['email' => $admin->email, 'token' => $token]);

                        Mail::raw("Set or reset your Ixoya admin password using this link. It expires in 30 minutes.\n\n".$url,
                            fn (Message $message) => $message->to($admin->email)->subject('Set your Ixoya admin password'));
                    }
                );
            } catch (Throwable $error) {
                Log::warning('Admin password reset email failed.', ['exception' => $error::class]);
            }
        }

        return response()->json(['message' => 'If the email has admin access, a password setup link will be sent.'])
            ->header('Cache-Control', 'private, no-store');
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'token' => 'required|string|max:255',
            'password' => ['required', 'confirmed', ...AdminAccount::passwordRules()],
        ]);
        $email = strtolower(trim($data['email']));
        $isOwner = AdminAccount::isSuperAdmin($email);

        $status = DB::transaction(function () use ($data, $email, $isOwner) {
            $account = AdminAccount::where('email', $email)->where('is_owner', $isOwner)->lockForUpdate()->first();
            if (! $account) {
                return Password::INVALID_USER;
            }

            return Password::broker('admins')->reset(
                ['email' => $email, 'is_owner' => $isOwner, 'token' => $data['token'], 'password' => $data['password']],
                fn (AdminAccount $admin, string $password) => $admin->forceFill(['password' => Hash::make($password)])->save()
            );
        });

        return $status === Password::PASSWORD_RESET
            ? response()->json(['message' => 'Password saved. You can now sign in.'])
            : response()->json(['message' => 'This password setup link is invalid or expired. Request a new link.'], 422);
    }
}
