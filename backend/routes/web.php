<?php

use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
|
| In development the React app is served by Vite on its own port and talks to
| this API across origins. Deployed, the built app is copied into public/ and
| served from here instead, which means one address, one port and one process
| for the office to start — and no CORS at all, because the browser is talking
| to the same origin it loaded the page from.
|
| See deploy/README.md.
|
*/

/**
 * Health check.
 *
 * Moved off `/` once that became the React app. Useful for confirming the
 * server is up from another machine without loading the whole frontend.
 */
Route::get('/health', function () {
    return response()->json([
        'service' => 'payroll',
        'status' => 'ok',
        'frontend_built' => file_exists(public_path('index.html')),
        'time' => now()->toIso8601String(),
    ]);
});

/**
 * Everything else is the React app.
 *
 * The SPA owns its own routing, so a deep link like /reports has no route on
 * this side and has to be answered with the same shell the browser would get
 * at `/`. Without this, refreshing any page but the first one would 404.
 */
Route::fallback(function () {
    // An unmatched API path must stay JSON. Without this it would answer an
    // HTML page, and a typo in a request URL would surface as an unreadable
    // parse error rather than a 404.
    if (request()->is('api/*')) {
        return response()->json([
            'success' => false,
            'message' => 'No such endpoint.',
        ], 404);
    }

    $index = public_path('index.html');

    if (! file_exists($index)) {
        return response()->json([
            'success' => false,
            'message' => 'The frontend has not been built yet. Run deploy\\Build.bat.',
        ], 503);
    }

    // Never cached: the filenames inside it change on every build, so a cached
    // shell would keep asking for assets that no longer exist. The assets
    // themselves are hashed and cached hard — see the Apache config.
    return response()
        ->file($index, ['Cache-Control' => 'no-cache, no-store, must-revalidate']);
});
