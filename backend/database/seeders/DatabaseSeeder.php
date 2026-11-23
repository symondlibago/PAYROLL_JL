<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * `php artisan db:seed` creates the one administrator account and the list of
 * deduction types — SSS, PhilHealth, Pag-IBIG, the loans and G-Bond.
 *
 * Both are safe to run against a real deployment: neither overwrites anything
 * that already exists, so a second run cannot reset a password or undo a rate
 * somebody has edited.
 *
 * Nothing here creates sample employees or payroll records. A fresh install
 * comes up with one login and an empty payroll.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            AdminUserSeeder::class,
            DeductionSettingSeeder::class,
        ]);
    }
}
