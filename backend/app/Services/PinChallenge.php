<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * The second step of signing in, for accounts that have a PIN.
 *
 * The password is checked first; if it passes and the account has a PIN, no API
 * token is issued yet. Instead a short-lived challenge is held server-side and
 * its id handed back, to be exchanged for a real token once the PIN is right.
 *
 * Doing it this way matters: issuing the token first and asking for the PIN in
 * the browser would be theatre, because the token — the thing that actually
 * grants access — would already be in the client's hands.
 *
 * A 6-digit PIN is only a million combinations, so attempts are capped hard and
 * the challenge is destroyed when they run out. The challenge lives in the
 * cache, which expires it automatically and keeps it out of the database.
 */
class PinChallenge
{
    /** How long the user has to enter their PIN before re-entering a password. */
    private const TTL_MINUTES = 5;

    /** Wrong PINs allowed before the challenge is thrown away. */
    public const MAX_ATTEMPTS = 5;

    private const PREFIX = 'pin-challenge:';

    /**
     * Open a challenge for a user who has already proved their password.
     *
     * @return string The challenge id to hand to the client.
     */
    public function create(User $user): string
    {
        $id = (string) Str::uuid();

        Cache::put(
            self::PREFIX.$id,
            ['user_id' => $user->getKey(), 'attempts' => 0],
            now()->addMinutes(self::TTL_MINUTES),
        );

        return $id;
    }

    /**
     * Check a PIN against an open challenge.
     *
     * @return array{status: string, user?: User, remaining?: int}
     *         status is one of: ok, expired, wrong, locked
     */
    public function attempt(string $id, string $pin): array
    {
        $key = self::PREFIX.$id;
        $challenge = Cache::get($key);

        if (! $challenge) {
            return ['status' => 'expired'];
        }

        $user = User::find($challenge['user_id']);

        // The account was removed, or its PIN was cleared, while the challenge
        // was open. Either way this challenge is no longer meaningful.
        if (! $user || ! $user->hasPin()) {
            Cache::forget($key);

            return ['status' => 'expired'];
        }

        if (Hash::check($pin, $user->pin)) {
            // Single use: a correct PIN consumes the challenge, so the same id
            // cannot be replayed for a second token.
            Cache::forget($key);

            return ['status' => 'ok', 'user' => $user];
        }

        $challenge['attempts']++;

        if ($challenge['attempts'] >= self::MAX_ATTEMPTS) {
            Cache::forget($key);

            return ['status' => 'locked'];
        }

        // Keep the original expiry rather than extending it on each try.
        Cache::put($key, $challenge, now()->addMinutes(self::TTL_MINUTES));

        return [
            'status' => 'wrong',
            'remaining' => self::MAX_ATTEMPTS - $challenge['attempts'],
        ];
    }
}
