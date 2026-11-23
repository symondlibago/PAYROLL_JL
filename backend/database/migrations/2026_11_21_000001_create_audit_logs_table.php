<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Append-only record of who changed what.
 *
 * Payroll is money. Without this there is no way to answer "who edited this
 * payslip", "who moved it to Paid", or "who deleted it" — which is exactly what
 * gets asked when an employee disputes a figure, or when something has to be
 * ruled out internally.
 *
 * Deliberately denormalised: the actor's name is copied in, so the log still
 * reads correctly after the account is renamed or removed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();

            // Who. Nullable because seeders and scheduled commands have no user.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('user_name');
            $table->string('user_role')->nullable();

            // What
            $table->string('event', 32);                 // created, updated, deleted, ...
            $table->string('auditable_type');            // model class
            $table->unsignedBigInteger('auditable_id');
            $table->string('description', 500)->nullable();

            // Before / after, limited to the attributes that actually changed.
            $table->json('old_values')->nullable();
            $table->json('new_values')->nullable();

            // Where from
            $table->string('ip_address', 45)->nullable();

            // created_at only: a log entry is never updated.
            $table->timestamp('created_at')->useCurrent();

            $table->index(['auditable_type', 'auditable_id'], 'audit_logs_auditable_idx');
            $table->index('created_at', 'audit_logs_created_at_idx');
            $table->index('user_id', 'audit_logs_user_idx');
            $table->index('event', 'audit_logs_event_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
    }
};
