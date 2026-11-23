<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Outside production, throw instead of silently dropping an attribute
        // that is not in a model's $fillable. On a payroll table that kind of
        // silent discard is the difference between a field being saved and
        // quietly staying at zero.
        Model::preventSilentlyDiscardingAttributes(! $this->app->isProduction());

        $this->configurePasswordResetLinks();
    }

    /**
     * Point reset links at the React app.
     *
     * By default Laravel builds this URL from a named web route. This backend
     * serves no HTML, so the link has to open the SPA's /reset-password screen
     * instead, carrying the token and address it needs.
     */
    private function configurePasswordResetLinks(): void
    {
        ResetPassword::createUrlUsing(function (User $user, string $token): string {
            return sprintf(
                '%s/reset-password?token=%s&email=%s',
                config('payroll.frontend_url'),
                $token,
                urlencode($user->email),
            );
        });
    }
}
