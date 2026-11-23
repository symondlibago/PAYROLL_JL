<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Frontend URL
    |--------------------------------------------------------------------------
    |
    | Where the React app is served from. Used to build links that are emailed
    | to people — currently the password reset link, which has to open the SPA
    | rather than a Laravel route, because this backend serves no HTML.
    |
    | This is a single canonical URL. FRONTEND_URLS (plural, in config/cors.php)
    | is the separate list of origins allowed to call the API.
    |
    */

    'frontend_url' => rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/'),

    /*
    |--------------------------------------------------------------------------
    | Audit Log Retention
    |--------------------------------------------------------------------------
    |
    | How many days of audit history to keep. Null keeps everything, which is
    | the safe default for payroll; set a number only if the table grows beyond
    | what you want to store, and check your retention obligations first.
    |
    */

    'audit_retention_days' => env('PAYROLL_AUDIT_RETENTION_DAYS') !== null
        ? (int) env('PAYROLL_AUDIT_RETENTION_DAYS')
        : null,

];
