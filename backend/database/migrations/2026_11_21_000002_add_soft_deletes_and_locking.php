<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Soft deletes, plus a lock flag on payroll records.
 *
 * Two problems this fixes:
 *
 * 1. Deleting was permanent. A payslip removed by mistake was simply gone, and
 *    because office_payrolls.employee_id cascades, deleting an employee took
 *    their whole payroll history with it. Soft deletes are UPDATEs, so the
 *    cascade never fires and nothing is actually lost.
 *
 * 2. A released pay period stayed editable forever. `locked_at` marks a record
 *    as final — the API refuses to change or delete it after that.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->softDeletes();
            $table->timestamp('locked_at')->nullable()->after('status');
            $table->index('locked_at', 'office_payrolls_locked_idx');
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->softDeletes();
        });
    }

    public function down(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->dropIndex('office_payrolls_locked_idx');
            $table->dropColumn(['deleted_at', 'locked_at']);
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->dropColumn('deleted_at');
        });
    }
};
