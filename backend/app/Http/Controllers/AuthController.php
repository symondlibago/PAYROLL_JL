<?php

namespace App\Http\Controllers;

use App\Http\Requests\LoginRequest;
use App\Models\User;
use App\Services\PinChallenge;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    /**
     * A valid bcrypt hash that matches no real password, used only to burn the
     * same CPU time as a genuine check. See login().
     */
    private const TIMING_SAFE_DUMMY_HASH = '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';

    public function __construct(private readonly PinChallenge $pinChallenge)
    {
    }

    /**
     * Issue an API token for valid credentials.
     *
     * Accepts either an email address or a username as the identifier. Rate
     * limited at the route level (throttle:login) so the endpoint cannot be used
     * to brute-force passwords.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::findByIdentifier($request->string('login')->toString());

        // Returning early for an unknown identifier would make "no such user"
        // measurably faster than "wrong password", which turns this endpoint
        // into an account-enumeration oracle. Hashing against a throwaway hash
        // keeps both paths the same cost.
        $passwordMatches = $user
            ? Hash::check($request->string('password'), $user->password)
            : Hash::check($request->string('password'), self::TIMING_SAFE_DUMMY_HASH);

        if (! $user || ! $passwordMatches) {
            // Deliberately vague: do not reveal whether the account exists.
            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials',
            ], 401);
        }

        // Checked only after the password, so this cannot be used to find out
        // which accounts exist. Saying plainly that the account is switched off
        // saves somebody retyping a password that was never the problem.
        if (! $user->isActive()) {
            return $this->refuseDeactivated();
        }

        // Accounts with a PIN get a second step. No token is issued yet —
        // handing one over and then asking for the PIN in the browser would
        // leave the thing that actually grants access already delivered.
        if ($user->hasPin()) {
            return response()->json([
                'success' => true,
                'requires_pin' => true,
                'pin_token' => $this->pinChallenge->create($user),
                'message' => 'Enter your 6-digit PIN to finish signing in.',
            ]);
        }

        return $this->issueToken($user);
    }

    /**
     * Second step of sign-in: exchange a PIN challenge for a token.
     */
    public function verifyPin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'pin_token' => ['required', 'string'],
            'pin' => ['required', 'string'],
        ]);

        $result = $this->pinChallenge->attempt(
            $validated['pin_token'],
            preg_replace('/\D/', '', $validated['pin']),
        );

        return match ($result['status']) {
            'ok' => $this->issueToken($result['user']),

            'locked' => response()->json([
                'success' => false,
                'message' => 'Too many incorrect PINs. Please sign in with your password again.',
            ], 429),

            'expired' => response()->json([
                'success' => false,
                'message' => 'That sign-in attempt has expired. Please enter your password again.',
            ], 410),

            default => response()->json([
                'success' => false,
                'message' => sprintf(
                    'Incorrect PIN. %d attempt%s left.',
                    $result['remaining'],
                    $result['remaining'] === 1 ? '' : 's',
                ),
                'remaining' => $result['remaining'],
            ], 422),
        };
    }

    private function issueToken(User $user): JsonResponse
    {
        // The last gate before a token exists. login() already checks this, but
        // the PIN step is a separate request and the account can be switched off
        // in between, so no token is minted without asking once more.
        if (! $user->isActive()) {
            return $this->refuseDeactivated();
        }

        return response()->json([
            'success' => true,
            'message' => 'Login successful',
            'user' => $user->toProfileArray(),
            'token' => $user->createToken('payroll-web')->plainTextToken,
        ]);
    }

    private function refuseDeactivated(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'This account has been deactivated. Ask an administrator to restore it.',
        ], 403);
    }

    /**
     * Revoke the token used for the current request.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json([
            'success' => true,
            'message' => 'Logged out successfully',
        ]);
    }

    /**
     * Revoke every token for the current user, on every device.
     */
    public function logoutAll(Request $request): JsonResponse
    {
        $request->user()->tokens()->delete();

        return response()->json([
            'success' => true,
            'message' => 'Signed out of all sessions',
        ]);
    }

    /**
     * The authenticated user. Used by the frontend on boot to confirm the stored
     * token is still valid before rendering the app.
     */
    public function user(Request $request): JsonResponse
    {
        return response()->json([
            'success' => true,
            'user' => $request->user()->toProfileArray(),
        ]);
    }
}
