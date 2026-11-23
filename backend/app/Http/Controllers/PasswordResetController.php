<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;

/**
 * Forgotten-password recovery.
 *
 * The password_reset_tokens table has existed since the first commit and
 * nothing used it: an administrator who forgot their password had no way back
 * in short of `php artisan tinker` on the server.
 *
 * Both endpoints are deliberately vague about whether an address exists, so
 * neither can be used to find out who has an account.
 */
class PasswordResetController extends Controller
{
    /**
     * Email a reset link.
     */
    public function sendLink(Request $request): JsonResponse
    {
        $request->validate([
            'email' => ['required', 'email', 'max:255'],
        ]);

        $status = Password::sendResetLink($request->only('email'));

        if ($status === Password::RESET_THROTTLED) {
            return response()->json([
                'success' => false,
                'message' => 'A reset link was sent recently. Please wait before asking for another.',
            ], 429);
        }

        // Always the same answer, whether or not the address is registered.
        return response()->json([
            'success' => true,
            'message' => 'If that email address has an account, a reset link is on its way.',
        ]);
    }

    /**
     * Complete the reset using the emailed token.
     */
    public function reset(Request $request): JsonResponse
    {
        $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'confirmed', PasswordRule::min(10)->letters()->numbers()],
        ]);

        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function (User $user, string $password): void {
                $user->forceFill([
                    'password' => $password,       // hashed by the model cast
                    'remember_token' => Str::random(60),
                ])->save();

                // Anyone holding a token for this account loses it. If the
                // reset was prompted by a suspected compromise, leaving old
                // sessions alive would defeat the point.
                $user->tokens()->delete();

                event(new PasswordReset($user));
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json([
                'success' => false,
                'message' => 'That reset link is invalid or has expired. Please request a new one.',
            ], 422);
        }

        return response()->json([
            'success' => true,
            'message' => 'Your password has been reset. You can sign in with it now.',
        ]);
    }
}
