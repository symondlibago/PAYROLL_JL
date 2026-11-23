<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Support\Providers\RouteServiceProvider as ServiceProvider;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;

class RouteServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // General API ceiling, per authenticated user or per IP for guests.
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(120)->by($request->user()?->id ?: $request->ip());
        });

        // Sign-in attempts. Keyed on IP *and* the submitted address so one
        // attacker cannot lock a real user out by burning their quota, and a
        // password-spraying run against many accounts is still throttled.
        RateLimiter::for('login', function (Request $request) {
            $email = (string) $request->input('email');

            return [
                Limit::perMinute(5)->by('login:'.$request->ip().'|'.mb_strtolower($email)),
                Limit::perMinute(20)->by('login-ip:'.$request->ip()),
            ];
        });

        // The PIN step needs its own bucket. Sharing the sign-in limiter keyed
        // it on an empty email address, so a couple of mistyped PINs tripped
        // the HTTP throttle before the challenge's own attempt counter could
        // run — and the user got a generic "too many requests" instead of
        // "incorrect PIN, 3 attempts left". The allowance here is deliberately
        // higher than PinChallenge::MAX_ATTEMPTS so the challenge governs, and
        // this is only a backstop against hammering.
        RateLimiter::for('pin', function (Request $request) {
            return [
                Limit::perMinute(10)->by('pin-token:'.(string) $request->input('pin_token')),
                Limit::perMinute(30)->by('pin-ip:'.$request->ip()),
            ];
        });

        $this->routes(function () {
            Route::middleware('api')
                ->prefix('api')
                ->group(base_path('routes/api.php'));

            Route::middleware('web')
                ->group(base_path('routes/web.php'));
        });
    }
}
