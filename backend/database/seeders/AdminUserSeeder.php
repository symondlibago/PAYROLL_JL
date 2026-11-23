<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Creates the single administrator account a new installation starts with.
 *
 * Change the four values below to whatever the account should be, run
 * `php artisan db:seed`, then sign in and set a real password on the Settings
 * page.
 *
 * These credentials are in the repository, so anyone who can read the code
 * knows the starting password. That stops mattering the moment it is changed
 * after the first sign-in — which is the point of PASSWORD being an obvious
 * placeholder rather than something that looks final.
 *
 * Re-running is safe. An account that already exists is left exactly as it is,
 * so seeding can never silently reset a live administrator's password.
 */
class AdminUserSeeder extends Seeder
{
    private const NAME = 'Administrator';

    private const USERNAME = 'admin';

    private const EMAIL = 'admin@amavi.com';

    private const PASSWORD = 'ChangeMe123';

    public function run(): void
    {
        // Both columns are unique, so a clash on either one would throw rather
        // than report anything useful.
        $exists = User::query()
            ->where('email', self::EMAIL)
            ->orWhere('username', self::USERNAME)
            ->exists();

        if ($exists) {
            $this->command->warn(
                'Admin account "'.self::USERNAME.'" already exists — left unchanged.'
            );

            return;
        }

        User::create([
            'name' => self::NAME,
            'username' => self::USERNAME,
            'email' => self::EMAIL,
            'password' => self::PASSWORD, // hashed by the User model's 'hashed' cast
            'role' => User::ROLE_ADMIN,
        ]);

        $this->command->newLine();
        $this->command->info('Administrator account created:');
        $this->command->line('   username:  '.self::USERNAME);
        $this->command->line('   password:  '.self::PASSWORD);
        $this->command->newLine();
        $this->command->warn('Sign in, then change the password on the Settings page.');
        $this->command->newLine();
    }
}
