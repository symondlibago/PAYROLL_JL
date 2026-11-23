<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Stop a deactivated account from using a token issued before it was switched off.
 *
 * Registered as the `active` alias in Http\Kernel and applied alongside
 * `auth:sanctum`. Deactivating a user already deletes their tokens, so this is a
 * backstop for the cases that bypasses: a row disabled directly in the database,
 * or a token minted in the same moment the account was being switched off.
 *
 * It answers 401, not 403. "Your account is off" means the token is no longer
 * good for anything, and 401 is what makes the browser clear the stored session
 * and return to the sign-in screen, where the reason is spelled out. A 403 would
 * leave it sitting on a page where every request failed.
 */
class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && ! $user->isActive()) {
            return response()->json([
                'success' => false,
                'message' => 'This account has been deactivated. Ask an administrator to restore it.',
            ], 401);
        }

        return $next($request);
    }
}
