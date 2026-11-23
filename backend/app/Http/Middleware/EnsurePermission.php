<?php

namespace App\Http\Middleware;

use App\Support\Permissions;
use Closure;
use Illuminate\Http\Request;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Restrict a route to accounts holding a given ability.
 *
 *   Route::get('employees', ...)->middleware('permission:employees.view');
 *
 * Registered as the `permission` alias in Http\Kernel. Several abilities may be
 * listed, and holding any one of them is enough:
 *
 *   ->middleware('permission:payroll.manage,payroll.close')
 *
 * This replaces `role:admin` on most routes. A role check could only ever
 * answer "is this person an administrator"; it had no way to express "this
 * person may process payroll but may not touch employees".
 */
class EnsurePermission
{
    public function handle(Request $request, Closure $next, string ...$abilities): Response
    {
        if ($abilities === []) {
            // A route gated on nothing would quietly let everybody through,
            // which is the opposite of what writing this middleware meant.
            throw new RuntimeException('The permission middleware needs at least one ability.');
        }

        foreach ($abilities as $ability) {
            // Catches a typo in a route definition at the first request rather
            // than leaving the route permanently unreachable with a 403.
            if (! Permissions::exists($ability)) {
                throw new RuntimeException(
                    "Unknown ability [{$ability}]. Add it to App\\Support\\Permissions first."
                );
            }
        }

        $user = $request->user();

        if (! $user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        foreach ($abilities as $ability) {
            if ($user->hasPermission($ability)) {
                return $next($request);
            }
        }

        return response()->json([
            'success' => false,
            'message' => $this->refusal($abilities),
        ], 403);
    }

    /**
     * Name the area rather than the ability key, so the message means something
     * to the person reading it in the browser.
     *
     * @param  array<int, string>  $abilities
     */
    private function refusal(array $abilities): string
    {
        $labels = [];

        foreach ($abilities as $ability) {
            $module = Permissions::moduleOf($ability);

            if ($module !== null) {
                $labels[Permissions::MODULES[$module]['label']] = true;
            }
        }

        $areas = implode(' or ', array_keys($labels));

        return $areas === ''
            ? 'You do not have access to this.'
            : "You do not have access to {$areas}. Ask an administrator to grant it on the Users & Access page.";
    }
}
