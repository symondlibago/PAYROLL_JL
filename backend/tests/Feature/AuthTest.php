<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // Throttle state is cached, so clear it between tests.
        RateLimiter::clear('login');
    }

    public function test_valid_credentials_return_a_token(): void
    {
        User::factory()->admin()->create([
            'email' => 'admin@example.com',
            'password' => 'correct-horse-9',
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'correct-horse-9',
        ]);

        $response->assertOk()
            ->assertJson(['success' => true])
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email', 'role']]);
    }

    public function test_the_login_response_never_includes_the_password_hash(): void
    {
        User::factory()->admin()->create([
            'email' => 'admin@example.com',
            'password' => 'correct-horse-9',
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'correct-horse-9',
        ]);

        $response->assertOk();
        $this->assertArrayNotHasKey('password', $response->json('user'));
    }

    public function test_a_wrong_password_is_rejected(): void
    {
        User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'correct-horse-9',
        ]);

        $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'wrong',
        ])->assertUnauthorized()->assertJson(['success' => false]);
    }

    public function test_an_unknown_address_gets_the_same_message_as_a_wrong_password(): void
    {
        // Distinguishing the two would let an attacker enumerate real accounts.
        $unknown = $this->postJson('/api/login', [
            'email' => 'nobody@example.com',
            'password' => 'whatever',
        ]);

        User::factory()->create([
            'email' => 'real@example.com',
            'password' => 'correct-horse-9',
        ]);

        $wrongPassword = $this->postJson('/api/login', [
            'email' => 'real@example.com',
            'password' => 'whatever',
        ]);

        $unknown->assertUnauthorized();
        $wrongPassword->assertUnauthorized();
        $this->assertSame($unknown->json('message'), $wrongPassword->json('message'));
    }

    public function test_login_is_rate_limited(): void
    {
        User::factory()->create(['email' => 'admin@example.com']);

        // The limiter allows 5 attempts per minute per IP + email.
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/login', [
                'email' => 'admin@example.com',
                'password' => 'wrong',
            ])->assertUnauthorized();
        }

        $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'wrong',
        ])->assertStatus(429);
    }

    public function test_there_is_no_public_registration_endpoint(): void
    {
        // The old /api/register accepted a `role` field, so anyone who could
        // reach the server could create themselves an admin account.
        $this->postJson('/api/register', [
            'name' => 'Intruder',
            'email' => 'intruder@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'admin',
        ])->assertNotFound();

        $this->assertDatabaseMissing('users', ['email' => 'intruder@example.com']);
    }

    public function test_creating_a_user_requires_authentication(): void
    {
        $this->postJson('/api/users', [
            'name' => 'Intruder',
            'username' => 'intruder',
            'email' => 'intruder@example.com',
            'password' => 'Password1234',
            'password_confirmation' => 'Password1234',
            'role' => 'admin',
        ])->assertUnauthorized();
    }

    public function test_staff_cannot_create_users(): void
    {
        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->postJson('/api/users', [
                'name' => 'New Admin',
                'username' => 'newadmin',
                'email' => 'new@example.com',
                'password' => 'Password1234',
                'password_confirmation' => 'Password1234',
                'role' => 'admin',
            ])
            ->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => 'new@example.com']);
    }

    public function test_an_admin_can_create_a_user(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', [
                'name' => 'New Staff',
                'username' => 'newstaff',
                'email' => 'new@example.com',
                'password' => 'Password1234',
                'password_confirmation' => 'Password1234',
                'role' => 'staff',
                'permissions' => ['payroll.view'],
            ])
            ->assertCreated();

        $this->assertDatabaseHas('users', [
            'email' => 'new@example.com',
            'role' => 'staff',
        ]);
    }

    public function test_a_user_cannot_be_created_with_an_unknown_role(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', [
                'name' => 'Odd One',
                'username' => 'oddone',
                'email' => 'odd@example.com',
                'password' => 'Password1234',
                'password_confirmation' => 'Password1234',
                'role' => 'superuser',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('role');
    }

    public function test_the_current_user_endpoint_requires_a_token(): void
    {
        $this->getJson('/api/user')->assertUnauthorized();
    }

    public function test_the_current_user_endpoint_returns_the_authenticated_user(): void
    {
        $user = User::factory()->admin()->create(['name' => 'Admin One']);

        $this->actingAs($user, 'sanctum')
            ->getJson('/api/user')
            ->assertOk()
            ->assertJson([
                'success' => true,
                'user' => ['name' => 'Admin One', 'role' => 'admin'],
            ]);
    }
}
