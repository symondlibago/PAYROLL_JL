<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Per-user page access, and a way to switch an account off.
 *
 * Before this, access was a single `role` column: admin could do everything and
 * staff could read everything. That is too blunt once more than one person uses
 * the system — the point of adding a second account is usually that they should
 * see *less*.
 *
 * `permissions` holds the list of granted ability keys (see App\Support\Permissions).
 * It is ignored for administrators, who always hold everything; storing a copy of
 * the full list for them would silently go out of date the moment a new page is
 * added.
 *
 * `is_active` revokes access without deleting the account. Deleting a user would
 * orphan their entries in the audit trail, which for payroll is exactly the
 * history you are keeping the trail for.
 */
return new class extends Migration
{
    /**
     * What a staff account could already reach before this migration: read
     * access to everything except the audit trail, which was admin-only.
     *
     * Hardcoded rather than read from App\Support\Permissions, because a
     * migration records what was true when it ran — if that file later changes,
     * this backfill must not change with it.
     */
    private const LEGACY_STAFF_ABILITIES = [
        'dashboard.view',
        'payroll.view',
        'employees.view',
        'deductions.view',
    ];

    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->json('permissions')->nullable()->after('role');
            $table->boolean('is_active')->default(true)->after('permissions');
        });

        // Existing staff keep exactly the access they had, so nobody loses a
        // page they were using the day this ships.
        DB::table('users')
            ->where('role', 'staff')
            ->update(['permissions' => json_encode(self::LEGACY_STAFF_ABILITIES)]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['permissions', 'is_active']);
        });
    }
};
