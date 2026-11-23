<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Standing deduction amounts, so accounting stops retyping them.
 *
 * Each row is one benefit (SSS, PhilHealth, Pag-IBIG, loans, ...) with the
 * amount to deduct and whether it applies to everybody. When a payroll is
 * processed, every benefit flagged `apply_to_all` pre-fills with its amount;
 * the operator can still override it for that one employee.
 *
 * These are DEFAULTS, not history. Each payroll row already stores the amounts
 * actually deducted, so editing a default here can never rewrite a period that
 * has already been processed — which is why this needs no effective-dating.
 * Changes are recorded in audit_logs.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('deduction_settings', function (Blueprint $table) {
            $table->id();

            // Matches the office_payrolls column it fills, e.g. "sss_deduction".
            $table->string('key', 64)->unique();
            $table->string('label');
            $table->string('group', 32)->default('other'); // government | loan | other
            $table->string('description', 255)->nullable();

            $table->decimal('amount', 10, 2)->default(0);
            $table->boolean('apply_to_all')->default(false);
            $table->boolean('is_active')->default(true);

            // Employer counterpart, as a multiple of the employee share.
            // Null means this benefit has no employer share.
            $table->decimal('employer_multiplier', 6, 3)->nullable();
            $table->string('employer_share_column', 64)->nullable();

            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->index(['is_active', 'sort_order'], 'deduction_settings_active_order_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deduction_settings');
    }
};
