<?php

namespace Database\Factories;

use App\Models\User;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\User>
 */
class UserFactory extends Factory
{
    protected $model = User::class;

    /** Hashed once per process — bcrypt is deliberately slow. */
    protected static ?string $password = null;

    /**
     * Read access to the day-to-day screens and nothing more.
     *
     * The default for a restricted account, matching what a staff user could
     * reach before access became per-account.
     *
     * @var array<int, string>
     */
    public const READ_ONLY = [
        'dashboard.view',
        'payroll.view',
        'employees.view',
        'deductions.view',
    ];

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password' => static::$password ??= Hash::make('password'),
            'pin' => null,
            'role' => User::ROLE_STAFF,
            'permissions' => self::READ_ONLY,
            'is_active' => true,
        ];
    }

    /**
     * Unrestricted. `permissions` stays null on purpose: an administrator's
     * abilities come from the live catalogue, not from a stored copy.
     */
    public function admin(): static
    {
        return $this->state(fn (array $attributes) => [
            'role' => User::ROLE_ADMIN,
            'permissions' => null,
        ]);
    }

    public function staff(): static
    {
        return $this->state(fn (array $attributes) => [
            'role' => User::ROLE_STAFF,
            'permissions' => self::READ_ONLY,
        ]);
    }

    /**
     * A restricted account holding exactly the given abilities.
     *
     * @param  array<int, string>  $abilities
     */
    public function withPermissions(array $abilities): static
    {
        return $this->state(fn (array $attributes) => [
            'role' => User::ROLE_STAFF,
            'permissions' => Permissions::normalize($abilities),
        ]);
    }

    /** A restricted account that can reach nothing at all. */
    public function withoutPermissions(): static
    {
        return $this->state(fn (array $attributes) => [
            'role' => User::ROLE_STAFF,
            'permissions' => [],
        ]);
    }

    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => false,
        ]);
    }
}
