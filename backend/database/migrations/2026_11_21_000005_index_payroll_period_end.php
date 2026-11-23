<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * An index on pay_period_end.
 *
 * Everything that looks at payroll over time keys on the END of the period:
 * the dashboard finds the most recent one, and all three reports select a
 * calendar year. There was an index on pay_period_start and a composite
 * starting with employee_id, but neither can serve a lookup on pay_period_end
 * alone — a composite index is only usable from its leftmost column inward.
 *
 * Without this every one of those queries reads the whole table, which is fine
 * at a few hundred rows and steadily less fine at a few hundred thousand.
 *
 * Note that the index only helps if the column is compared directly. Laravel's
 * whereDate() and whereYear() compile to DATE(col) = ? and YEAR(col) = ?, and
 * wrapping a column in a function makes MySQL ignore any index on it — so the
 * queries were changed to plain comparisons and BETWEEN ranges at the same
 * time as this was added.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->index('pay_period_end', 'office_payrolls_period_end_idx');
        });
    }

    public function down(): void
    {
        Schema::table('office_payrolls', function (Blueprint $table) {
            $table->dropIndex('office_payrolls_period_end_idx');
        });
    }
};
