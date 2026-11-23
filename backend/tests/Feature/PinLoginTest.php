<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\PinChallenge;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

/**
 * Signing in with a PIN as the second step.
 */
class PinLoginTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'correct-horse-9';

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('login');
    }

    private function userWithPin(): User
    {
        return User::factory()->admin()->create([
            'username' => 'adminone',
            'password' => self::PASSWORD,
            'pin' => '123456',
        ]);
    }

    /** Sign in with the password and return the challenge id. */
    private function startSignIn(): string
    {
        $response = $this->postJson('/api/login', [
            'login' => 'adminone',
            'password' => self::PASSWORD,
        ])->assertOk();

        return $response->json('pin_token');
    }

    /* --- Without a PIN ---------------------------------------------------- */

    public function test_an_account_without_a_pin_signs_in_in_one_step(): void
    {
        User::factory()->create(['username' => 'nopin', 'password' => self::PASSWORD]);

        $this->postJson('/api/login', ['login' => 'nopin', 'password' => self::PASSWORD])
            ->assertOk()
            ->assertJsonStructure(['token', 'user'])
            ->assertJsonMissing(['requires_pin' => true]);
    }

    /* --- With a PIN ------------------------------------------------------- */

    public function test_an_account_with_a_pin_gets_no_token_from_the_password_alone(): void
    {
        $this->userWithPin();

        $response = $this->postJson('/api/login', [
            'login' => 'adminone',
            'password' => self::PASSWORD,
        ])->assertOk();

        // The whole point: the thing that grants access is withheld until the
        // PIN is right. A token issued here would make the prompt theatre.
        $response->assertJson(['requires_pin' => true]);
        $this->assertNull($response->json('token'));
        $this->assertNotNull($response->json('pin_token'));
    }

    public function test_the_correct_pin_returns_a_token(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123456'])
            ->assertOk()
            ->assertJsonStructure(['token', 'user' => ['id', 'username', 'role']]);
    }

    public function test_the_issued_token_actually_works(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        $token = $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123456'])
            ->assertOk()
            ->json('token');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user')
            ->assertOk()
            ->assertJson(['user' => ['username' => 'adminone']]);
    }

    public function test_separators_in_the_pin_are_ignored(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123 456'])
            ->assertOk()
            ->assertJsonStructure(['token']);
    }

    public function test_a_wrong_pin_is_refused_and_counts_down(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '000000'])
            ->assertStatus(422)
            ->assertJson(['success' => false, 'remaining' => PinChallenge::MAX_ATTEMPTS - 1]);
    }

    public function test_the_challenge_is_destroyed_after_too_many_wrong_pins(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        // A 6-digit PIN is only a million combinations, so attempts are capped.
        for ($attempt = 1; $attempt < PinChallenge::MAX_ATTEMPTS; $attempt++) {
            $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '000000'])
                ->assertStatus(422);
        }

        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '000000'])
            ->assertStatus(429);

        // Even the correct PIN no longer works — the password step must be redone.
        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123456'])
            ->assertStatus(410);
    }

    public function test_a_challenge_cannot_be_reused_after_it_succeeds(): void
    {
        $this->userWithPin();
        $challenge = $this->startSignIn();

        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123456'])->assertOk();

        // Single use, so a captured challenge id cannot buy a second token.
        $this->postJson('/api/login/pin', ['pin_token' => $challenge, 'pin' => '123456'])
            ->assertStatus(410);
    }

    public function test_an_unknown_challenge_is_refused(): void
    {
        $this->postJson('/api/login/pin', ['pin_token' => 'made-up', 'pin' => '123456'])
            ->assertStatus(410);
    }

    public function test_removing_the_pin_returns_sign_in_to_one_step(): void
    {
        $user = $this->userWithPin();

        $user->update(['pin' => null]);

        $this->postJson('/api/login', ['login' => 'adminone', 'password' => self::PASSWORD])
            ->assertOk()
            ->assertJsonStructure(['token']);
    }

    public function test_a_wrong_password_never_reaches_the_pin_step(): void
    {
        $this->userWithPin();

        $response = $this->postJson('/api/login', ['login' => 'adminone', 'password' => 'wrong'])
            ->assertUnauthorized();

        $this->assertNull($response->json('pin_token'));
    }
}
