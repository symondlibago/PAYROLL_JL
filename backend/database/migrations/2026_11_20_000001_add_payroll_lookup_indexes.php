<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Indexes for the queries the app actually runs.
 *
 * Both listing screens filter by status, pay period and employee. Without these
 * the payroll table is a full scan on every page load, which is fine at 15 rows
 * and not fine at 15 periods x a few hundred employees.
 *
 * Note: a UNIQUE constraint on (employee_id, pay_period_start, pay_period_end)
 * would be the stronger guarantee against paying someone twice for one period,
 * but adding it would require deleting pre-existing duplicate rows. Deleting
 * payroll records from a migration is not something this should do silently, so
 * the rule is enforced in the application layer instead
 * (StoreOfficePayrollRequest). Once you have confirmed production has no
 * duplicates, promoting this to a unique index is a one-line change.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->index(['employee_id', 'pay_period_start', 'pay_period_end'], 'office_payrolls_employee_period_idx');
            $table->index('status', 'office_payrolls_status_idx');
            $table->index('pay_period_start', 'office_payrolls_period_start_idx');
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->index('status', 'employees_status_idx');
            $table->index('id_number', 'employees_id_number_idx');
        });
    }

    public function down(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->dropIndex('office_payrolls_employee_period_idx');
            $table->dropIndex('office_payrolls_status_idx');
            $table->dropIndex('office_payrolls_period_start_idx');
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->dropIndex('employees_status_idx');
            $table->dropIndex('employees_id_number_idx');
        });
    }
};
