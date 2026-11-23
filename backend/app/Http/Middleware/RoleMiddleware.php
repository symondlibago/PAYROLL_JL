<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Restrict a route to specific roles, e.g. ->middleware('role:admin').
 *
 * Registered as the `role` alias in Http\Kernel. This class existed before but
 * was never registered and never applied to a route, so every role check in the
 * system was happening in the browser only.
 */
class RoleMiddleware
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        if (! in_array($user->role, $roles, true)) {
            return response()->json([
                'success' => false,
                'message' => 'Access denied. This action requires one of the following roles: '
                    .implode(', ', $roles).'.',
            ], 403);
        }

        return $next($request);
    }
}
