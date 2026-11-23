<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('login');
    }

    public function test_a_reset_link_is_emailed_for_a_known_address(): void
    {
        Notification::fake();
        $user = User::factory()->create(['email' => 'admin@example.com']);

        $this->postJson('/api/forgot-password', ['email' => 'admin@example.com'])
            ->assertOk()
            ->assertJson(['success' => true]);

        Notification::assertSentTo($user, ResetPassword::class);
    }

    public function test_an_unknown_address_gets_the_same_answer(): void
    {
        Notification::fake();

        // Must not reveal who has an account.
        $this->postJson('/api/forgot-password', ['email' => 'nobody@example.com'])
            ->assertOk()
            ->assertJson(['success' => true]);

        Notification::assertNothingSent();
    }

    public function test_the_reset_link_points_at_the_frontend(): void
    {
        config(['payroll.frontend_url' => 'https://payroll.example.com']);

        Notification::fake();
        $user = User::factory()->create(['email' => 'admin@example.com']);

        $this->postJson('/api/forgot-password', ['email' => 'admin@example.com'])->assertOk();

        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user) {
            $mail = $notification->toMail($user);

            // The backend serves no HTML, so the link has to open the SPA.
            return str_contains($mail->actionUrl, 'https://payroll.example.com/reset-password')
                && str_contains($mail->actionUrl, 'token=')
                && str_contains($mail->actionUrl, urlencode($user->email));
        });
    }

    public function test_a_valid_token_resets_the_password(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'old-password-11',
        ]);

        $token = Password::createToken($user);

        $this->postJson('/api/reset-password', [
            'token' => $token,
            'email' => 'admin@example.com',
            'password' => 'brand-new-secret-77',
            'password_confirmation' => 'brand-new-secret-77',
        ])->assertOk()->assertJson(['success' => true]);

        $this->assertTrue(Hash::check('brand-new-secret-77', $user->fresh()->password));
    }

    public function test_resetting_revokes_every_existing_session(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'old-password-11',
        ]);

        $user->createToken('phone');
        $user->createToken('laptop');
        $this->assertCount(2, $user->tokens);

        $this->postJson('/api/reset-password', [
            'token' => Password::createToken($user),
            'email' => 'admin@example.com',
            'password' => 'brand-new-secret-77',
            'password_confirmation' => 'brand-new-secret-77',
        ])->assertOk();

        // If the reset was prompted by a suspected compromise, leaving the old
        // sessions alive would defeat the point.
        $this->assertCount(0, $user->fresh()->tokens);
    }

    public function test_an_invalid_token_is_refused(): void
    {
        User::factory()->create(['email' => 'admin@example.com', 'password' => 'old-password-11']);

        $this->postJson('/api/reset-password', [
            'token' => 'not-a-real-token',
            'email' => 'admin@example.com',
            'password' => 'brand-new-secret-77',
            'password_confirmation' => 'brand-new-secret-77',
        ])->assertStatus(422)->assertJson(['success' => false]);
    }

    public function test_a_weak_new_password_is_refused(): void
    {
        $user = User::factory()->create(['email' => 'admin@example.com']);

        $this->postJson('/api/reset-password', [
            'token' => Password::createToken($user),
            'email' => 'admin@example.com',
            'password' => 'short',
            'password_confirmation' => 'short',
        ])->assertStatus(422)->assertJsonValidationErrors('password');
    }

    public function test_requesting_a_link_is_rate_limited(): void
    {
        Notification::fake();
        User::factory()->create(['email' => 'admin@example.com']);

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/forgot-password', ['email' => 'admin@example.com']);
        }

        $this->postJson('/api/forgot-password', ['email' => 'admin@example.com'])
            ->assertStatus(429);
    }
}
