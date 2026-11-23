<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdatePasswordRequest;
use App\Http\Requests\UpdatePinRequest;
use App\Http\Requests\UpdateProfileRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Account settings for the signed-in user.
 *
 * Every action here is scoped to `$request->user()` — there is no user id in any
 * of these routes, so one account can never edit another through them.
 */
class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json([
            'success' => true,
            'user' => $request->user()->toProfileArray(),
        ]);
    }

    /**
     * Change name, username and email address.
     */
    public function update(UpdateProfileRequest $request): JsonResponse
    {
        $user = $request->user();

        $user->update($request->safe()->only(['name', 'username', 'email']));

        return response()->json([
            'success' => true,
            'message' => 'Your profile has been updated.',
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }

    /**
     * Change the account password.
     *
     * Every other session is signed out afterwards: if the password is being
     * changed because it may have been exposed, leaving the old sessions alive
     * would defeat the point.
     */
    public function updatePassword(UpdatePasswordRequest $request): JsonResponse
    {
        $user = $request->user();

        // Only a real bearer token has a row to keep. When the request is
        // authenticated some other way (a guard acting as the user, as in
        // tests), currentAccessToken() is a TransientToken with no id — in that
        // case there is nothing to preserve and every token goes.
        $currentToken = $user->currentAccessToken();
        $currentTokenId = $currentToken instanceof PersonalAccessToken
            ? $currentToken->getKey()
            : null;

        $user->update(['password' => $request->validated('password')]);

        $user->tokens()
            ->when($currentTokenId, fn ($query) => $query->whereKeyNot($currentTokenId))
            ->delete();

        return response()->json([
            'success' => true,
            'message' => 'Your password has been changed. Other devices have been signed out.',
        ]);
    }

    /**
     * Set or replace the 6-digit PIN.
     */
    public function updatePin(UpdatePinRequest $request): JsonResponse
    {
        $user = $request->user();
        $hadPin = $user->hasPin();

        $user->update(['pin' => $request->validated('pin')]);

        return response()->json([
            'success' => true,
            'message' => $hadPin ? 'Your PIN has been changed.' : 'Your PIN has been set.',
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }

    /**
     * Remove the PIN.
     */
    public function destroyPin(Request $request): JsonResponse
    {
        $request->validate(['current_password' => ['required', 'current_password']]);

        $user = $request->user();
        $user->update(['pin' => null]);

        return response()->json([
            'success' => true,
            'message' => 'Your PIN has been removed.',
            'user' => $user->fresh()->toProfileArray(),
        ]);
    }
}
