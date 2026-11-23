<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class ProfileTest extends TestCase
{
    use RefreshDatabase;

    private const CURRENT_PASSWORD = 'correct-horse-9';

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('login');
    }

    private function user(array $attributes = []): User
    {
        return User::factory()->admin()->create(array_merge([
            'name' => 'Admin One',
            'username' => 'adminone',
            'email' => 'admin@example.com',
            'password' => self::CURRENT_PASSWORD,
        ], $attributes));
    }

    /* --- Signing in with a username ------------------------------------- */

    public function test_sign_in_works_with_an_email_address(): void
    {
        $this->user();

        $this->postJson('/api/login', [
            'login' => 'admin@example.com',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk()->assertJson(['success' => true]);
    }

    public function test_sign_in_works_with_a_username(): void
    {
        $this->user();

        $this->postJson('/api/login', [
            'login' => 'adminone',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk()->assertJson(['success' => true]);
    }

    public function test_the_identifier_is_not_case_sensitive(): void
    {
        $this->user();

        $this->postJson('/api/login', [
            'login' => 'AdminOne',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk();

        RateLimiter::clear('login');

        $this->postJson('/api/login', [
            'login' => 'ADMIN@EXAMPLE.COM',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk();
    }

    public function test_the_legacy_email_field_is_still_accepted(): void
    {
        // An older cached copy of the frontend still posts { email, password }.
        $this->user();

        $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk();
    }

    public function test_sign_in_response_includes_the_username_but_no_secrets(): void
    {
        $this->user();

        $response = $this->postJson('/api/login', [
            'login' => 'adminone',
            'password' => self::CURRENT_PASSWORD,
        ])->assertOk();

        $this->assertSame('adminone', $response->json('user.username'));
        $this->assertFalse($response->json('user.has_pin'));
        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertArrayNotHasKey('pin', $response->json('user'));
    }

    /* --- Profile details ------------------------------------------------- */

    public function test_the_profile_endpoint_requires_authentication(): void
    {
        $this->getJson('/api/profile')->assertUnauthorized();
    }

    public function test_a_user_can_change_their_name_username_and_email(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile', [
                'current_password' => self::CURRENT_PASSWORD,
                'name' => 'Admin Uno',
                'username' => 'admin.uno',
                'email' => 'uno@example.com',
            ])
            ->assertOk()
            ->assertJson(['success' => true, 'user' => ['username' => 'admin.uno']]);

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'name' => 'Admin Uno',
            'username' => 'admin.uno',
            'email' => 'uno@example.com',
        ]);
    }

    public function test_changing_the_profile_requires_the_current_password(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile', [
                'current_password' => 'not-the-password',
                'name' => 'Hijacked',
                'username' => 'hijacked',
                'email' => 'attacker@example.com',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('current_password');

        $this->assertDatabaseHas('users', ['id' => $user->id, 'email' => 'admin@example.com']);
    }

    public function test_a_username_cannot_be_taken_from_another_account(): void
    {
        $this->user();
        $other = User::factory()->create(['username' => 'taken', 'email' => 'other@example.com']);

        $this->actingAs($other, 'sanctum')
            ->putJson('/api/profile', [
                'current_password' => 'password',
                'name' => 'Other',
                'username' => 'adminone',
                'email' => 'other@example.com',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('username');
    }

    public function test_keeping_your_own_username_is_not_a_conflict(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile', [
                'current_password' => self::CURRENT_PASSWORD,
                'name' => 'Renamed Only',
                'username' => 'adminone',
                'email' => 'admin@example.com',
            ])
            ->assertOk();
    }

    public function test_usernames_with_invalid_characters_are_rejected(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile', [
                'current_password' => self::CURRENT_PASSWORD,
                'name' => 'Admin One',
                'username' => 'has spaces!',
                'email' => 'admin@example.com',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('username');
    }

    /* --- Password -------------------------------------------------------- */

    public function test_a_user_can_change_their_password(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/password', [
                'current_password' => self::CURRENT_PASSWORD,
                'password' => 'brand-new-secret-77',
                'password_confirmation' => 'brand-new-secret-77',
            ])
            ->assertOk();

        $this->assertTrue(Hash::check('brand-new-secret-77', $user->fresh()->password));
    }

    public function test_changing_the_password_requires_the_current_one(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/password', [
                'current_password' => 'wrong',
                'password' => 'brand-new-secret-77',
                'password_confirmation' => 'brand-new-secret-77',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('current_password');

        $this->assertTrue(Hash::check(self::CURRENT_PASSWORD, $user->fresh()->password));
    }

    public function test_a_weak_password_is_rejected(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/password', [
                'current_password' => self::CURRENT_PASSWORD,
                'password' => 'short',
                'password_confirmation' => 'short',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');
    }

    public function test_mismatched_confirmation_is_rejected(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/password', [
                'current_password' => self::CURRENT_PASSWORD,
                'password' => 'brand-new-secret-77',
                'password_confirmation' => 'something-else-88',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');
    }

    public function test_changing_the_password_signs_out_other_devices(): void
    {
        $user = $this->user();

        // A session on some other device.
        $user->createToken('other-device');
        $this->assertCount(1, $user->tokens);

        // Sign in here, then change the password using this session's token.
        $token = $user->createToken('this-device')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->putJson('/api/profile/password', [
                'current_password' => self::CURRENT_PASSWORD,
                'password' => 'brand-new-secret-77',
                'password_confirmation' => 'brand-new-secret-77',
            ])
            ->assertOk();

        // Only the current session survives.
        $remaining = $user->fresh()->tokens;
        $this->assertCount(1, $remaining);
        $this->assertSame('this-device', $remaining->first()->name);
    }

    /* --- PIN -------------------------------------------------------------- */

    public function test_a_user_can_set_a_six_digit_pin(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/pin', [
                'current_password' => self::CURRENT_PASSWORD,
                'pin' => '123456',
                'pin_confirmation' => '123456',
            ])
            ->assertOk()
            ->assertJson(['user' => ['has_pin' => true]]);

        $user->refresh();
        $this->assertTrue($user->hasPin());
    }

    public function test_the_pin_is_stored_hashed_never_in_plain_text(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/pin', [
                'current_password' => self::CURRENT_PASSWORD,
                'pin' => '123456',
                'pin_confirmation' => '123456',
            ])
            ->assertOk();

        $stored = $user->fresh()->pin;

        $this->assertNotSame('123456', $stored);
        $this->assertTrue(Hash::check('123456', $stored));
        $this->assertDatabaseMissing('users', ['id' => $user->id, 'pin' => '123456']);
    }

    public function test_a_pin_that_is_not_six_digits_is_rejected(): void
    {
        $user = $this->user();

        foreach (['12345', '1234567', 'abcdef'] as $candidate) {
            $this->actingAs($user, 'sanctum')
                ->putJson('/api/profile/pin', [
                    'current_password' => self::CURRENT_PASSWORD,
                    'pin' => $candidate,
                    'pin_confirmation' => $candidate,
                ])
                ->assertStatus(422)
                ->assertJsonValidationErrors('pin');
        }
    }

    public function test_separators_in_a_pin_are_ignored(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/pin', [
                'current_password' => self::CURRENT_PASSWORD,
                'pin' => '123 456',
                'pin_confirmation' => '123-456',
            ])
            ->assertOk();

        $this->assertTrue(Hash::check('123456', $user->fresh()->pin));
    }

    public function test_setting_a_pin_requires_the_current_password(): void
    {
        $user = $this->user();

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/pin', [
                'current_password' => 'wrong',
                'pin' => '123456',
                'pin_confirmation' => '123456',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('current_password');

        $this->assertFalse($user->fresh()->hasPin());
    }

    public function test_a_user_can_remove_their_pin(): void
    {
        $user = $this->user(['pin' => '123456']);
        $this->assertTrue($user->hasPin());

        $this->actingAs($user, 'sanctum')
            ->deleteJson('/api/profile/pin', ['current_password' => self::CURRENT_PASSWORD])
            ->assertOk()
            ->assertJson(['user' => ['has_pin' => false]]);

        $this->assertFalse($user->fresh()->hasPin());
    }

    public function test_removing_a_pin_requires_the_current_password(): void
    {
        $user = $this->user(['pin' => '123456']);

        $this->actingAs($user, 'sanctum')
            ->deleteJson('/api/profile/pin', ['current_password' => 'wrong'])
            ->assertStatus(422);

        $this->assertTrue($user->fresh()->hasPin());
    }
}
