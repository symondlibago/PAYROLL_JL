<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Collapse the roles inherited from the equipment-monitoring app.
 *
 * That app had 'admin', 'designer' and 'user'. The payroll system has two:
 * 'admin' (can process payroll and manage employees) and 'staff' (read-only).
 * Anything that is not an admin becomes staff, which is the safe direction —
 * nobody gains access they did not already have.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')
            ->whereNotIn('role', User::ROLES)
            ->update(['role' => User::ROLE_STAFF]);
    }

    public function down(): void
    {
        // Intentionally irreversible: the original 'designer' / 'user'
        // distinction carries no meaning in a payroll system, so there is
        // nothing faithful to restore.
    }
};
