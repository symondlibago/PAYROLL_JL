<?php

/*
|--------------------------------------------------------------------------
| Cross-Origin Resource Sharing (CORS) Configuration
|--------------------------------------------------------------------------
|
| Origins come from the FRONTEND_URLS environment variable (comma separated)
| so that production can be locked to the real frontend domain without a code
| change. The previous configuration allowed '*' together with
| supports_credentials: true, which is a combination browsers reject outright
| and which, for a token-based API, meant any website could call this API from
| a visitor's browser.
|
| supports_credentials is false because the SPA authenticates with an
| Authorization: Bearer header, not with cookies.
|
*/

$origins = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('FRONTEND_URLS', 'http://localhost:3000,http://localhost:5173'))
)));

/*
|--------------------------------------------------------------------------
| Office network origins
|--------------------------------------------------------------------------
|
| The system runs on one PC and the rest of the office opens it over the LAN,
| so the browser's Origin is that PC's address — http://192.168.1.50:5173 or
| whatever the router handed out today. Listing those in FRONTEND_URLS would
| mean editing the environment file every time an IP changed, and the whole
| point of working the address out from the browser is to avoid that.
|
| So private network ranges are matched by pattern instead. Only the three
| RFC 1918 blocks and loopback — NOT a wildcard, which would let any website
| on the internet call this API from a staff member's browser.
|
| Set ALLOW_LAN_ORIGINS=false if this is ever put behind a real domain, where
| requests should only come from that domain.
|
*/
$privateNetworkOrigin = '#^https?://('
    .'localhost'
    .'|127\.\d{1,3}\.\d{1,3}\.\d{1,3}'         // 127.0.0.0/8
    .'|10\.\d{1,3}\.\d{1,3}\.\d{1,3}'          // 10.0.0.0/8
    .'|192\.168\.\d{1,3}\.\d{1,3}'             // 192.168.0.0/16
    .'|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}'  // 172.16.0.0/12
    .')(:\d{1,5})?$#';

$allowLan = filter_var(env('ALLOW_LAN_ORIGINS', true), FILTER_VALIDATE_BOOLEAN);

return [

    'paths' => ['api/*'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    'allowed_origins' => $origins,

    'allowed_origins_patterns' => $allowLan ? [$privateNetworkOrigin] : [],

    'allowed_headers' => ['Accept', 'Authorization', 'Content-Type', 'X-Requested-With'],

    'exposed_headers' => [],

    'max_age' => 3600,

    'supports_credentials' => false,

];
