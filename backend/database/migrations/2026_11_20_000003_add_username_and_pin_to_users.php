<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Adds a username (an alternative to the email address at sign-in) and an
 * optional 6-digit PIN to user accounts.
 *
 * The PIN column stores a bcrypt hash, never the digits themselves — a 6-digit
 * PIN is trivially brute-forced offline if it is ever stored in the clear.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('username')->nullable()->unique()->after('name');
            $table->string('pin')->nullable()->after('password');
        });

        $this->backfillUsernames();
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['username']);
            $table->dropColumn(['username', 'pin']);
        });
    }

    /**
     * Give every existing account a username derived from its email address, so
     * nobody is left unable to use the new sign-in field.
     */
    private function backfillUsernames(): void
    {
        $taken = [];

        foreach (DB::table('users')->whereNull('username')->get(['id', 'email']) as $user) {
            $base = Str::slug(Str::before($user->email, '@'), '') ?: 'user';
            $candidate = $base;
            $suffix = 1;

            while (in_array($candidate, $taken, true)
                || DB::table('users')->where('username', $candidate)->exists()) {
                $candidate = $base.(++$suffix);
            }

            $taken[] = $candidate;

            DB::table('users')->where('id', $user->id)->update(['username' => $candidate]);
        }
    }
};
