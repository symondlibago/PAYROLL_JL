<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Models\User;
use App\Services\PayrollCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OfficePayrollApiTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->admin()->create();
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(Employee $employee, array $overrides = []): array
    {
        return array_merge([
            'employee_id' => $employee->id,
            'pay_period_start' => '2026-10-01',
            'pay_period_end' => '2026-10-15',
            'total_days_worked' => 10,
            'mode_of_payment' => 'Cash',
        ], $overrides);
    }

    // --- Access control ----------------------------------------------------

    public function test_payroll_is_not_readable_without_a_token(): void
    {
        $this->getJson('/api/office-payrolls')->assertUnauthorized();
    }

    public function test_payroll_cannot_be_created_without_a_token(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $this->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertUnauthorized();

        $this->assertDatabaseCount('office_payrolls', 0);
    }

    public function test_staff_cannot_process_payroll(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertForbidden();
    }

    // --- Creating ----------------------------------------------------------

    public function test_an_admin_can_process_payroll_and_totals_are_computed_server_side(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee, [
                'total_days_worked' => 10,    // 10 x 800 = 8,000.00
                'ot_regular_hours' => 4,      //  4 x 100 x 1.25 = 500.00
                'sss_deduction' => 500,
            ]))
            ->assertCreated();

        $this->assertSame('8000.00', $response->json('data.basic_salary'));
        $this->assertSame('500.00', $response->json('data.overtime_pay'));
        $this->assertSame('8500.00', $response->json('data.gross_pay'));
        $this->assertSame('500.00', $response->json('data.total_deductions'));
        $this->assertSame('8000.00', $response->json('data.net_pay'));
    }

    public function test_client_supplied_totals_are_ignored(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        // A crafted request must not be able to change what someone is paid
        // without changing the attendance that justifies it.
        $response = $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee, [
                'total_days_worked' => 10,
                'net_pay' => 999999,
                'gross_pay' => 999999,
                'basic_salary' => 999999,
                'total_deductions' => 0,
            ]))
            ->assertCreated();

        $this->assertSame('8000.00', $response->json('data.net_pay'));
        $this->assertSame('8000.00', $response->json('data.gross_pay'));
    }

    public function test_the_employee_snapshot_is_captured_at_processing_time(): void
    {
        $employee = Employee::factory()->withRate(800)->create([
            'name' => 'Juan Dela Cruz',
            'position' => 'Accountant',
            'id_number' => 'EMP-4001',
        ]);

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertCreated();

        $this->assertDatabaseHas('office_payrolls', [
            'employee_id' => $employee->id,
            'employee_name' => 'Juan Dela Cruz',
            'position' => 'Accountant',
            'employee_code' => 'EMP-4001',
            'daily_rate' => '800.00',
        ]);
    }

    public function test_renaming_an_employee_does_not_rewrite_historical_payslips(): void
    {
        $employee = Employee::factory()->withRate(800)->create(['name' => 'Juan Dela Cruz']);

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertCreated();

        $employee->update(['name' => 'Juan Dela Cruz-Santos']);

        $this->assertDatabaseHas('office_payrolls', ['employee_name' => 'Juan Dela Cruz']);
    }

    public function test_the_same_employee_cannot_be_processed_twice_for_one_period(): void
    {
        $employee = Employee::factory()->withRate(800)->create();
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertCreated();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee))
            ->assertStatus(422)
            ->assertJsonValidationErrors('employee_id');

        $this->assertDatabaseCount('office_payrolls', 1);
    }

    public function test_a_payroll_period_must_not_end_before_it_starts(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee, [
                'pay_period_start' => '2026-10-15',
                'pay_period_end' => '2026-10-01',
            ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('pay_period_end');
    }

    public function test_negative_attendance_is_rejected(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', $this->payload($employee, [
                'total_days_worked' => -5,
                'ot_regular_hours' => -2,
            ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['total_days_worked', 'ot_regular_hours']);
    }

    public function test_payroll_cannot_be_created_for_an_unknown_employee(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/office-payrolls', [
                'employee_id' => 99999,
                'pay_period_start' => '2026-10-01',
                'pay_period_end' => '2026-10-15',
                'total_days_worked' => 10,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('employee_id');
    }

    // --- Updating ----------------------------------------------------------

    public function test_updating_attendance_recomputes_the_totals(): void
    {
        $payroll = $this->existingPayroll();

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", ['total_days_worked' => 5])
            ->assertOk();

        $this->assertSame('4000.00', $response->json('data.basic_salary'));
        $this->assertSame('4000.00', $response->json('data.net_pay'));
    }

    public function test_a_partial_update_leaves_untouched_figures_alone(): void
    {
        // The status dropdown sends only { status }, so a partial update must
        // not reset every other field to zero.
        $payroll = $this->existingPayroll(['ot_regular_hours' => 4, 'sss_deduction' => 500]);

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", ['status' => 'Paid'])
            ->assertOk();

        $this->assertSame('Paid', $response->json('data.status'));
        $this->assertSame('8000.00', $response->json('data.basic_salary'));
        $this->assertSame('500.00', $response->json('data.overtime_pay'));
        $this->assertSame('500.00', $response->json('data.total_deductions'));
        $this->assertSame('8000.00', $response->json('data.net_pay'));
    }

    public function test_an_update_cannot_repoint_a_payroll_at_another_employee(): void
    {
        $payroll = $this->existingPayroll();
        $someoneElse = Employee::factory()->withRate(5000)->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", [
                'employee_id' => $someoneElse->id,
            ])
            ->assertOk();

        // Still attached to the original employee, still priced at their rate.
        $this->assertSame($payroll->employee_id, $payroll->fresh()->employee_id);
        $this->assertSame('800.00', (string) $payroll->fresh()->daily_rate);
    }

    public function test_editing_a_payroll_uses_the_rate_it_was_processed_at(): void
    {
        $payroll = $this->existingPayroll();

        // A later raise must not retroactively reprice a period that has
        // already been processed.
        Employee::findOrFail($payroll->employee_id)->update(['rate' => 2000]);

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", ['total_days_worked' => 10])
            ->assertOk();

        $this->assertSame('8000.00', $response->json('data.basic_salary'));
    }

    public function test_an_unknown_status_is_rejected(): void
    {
        $payroll = $this->existingPayroll();

        $this->actingAs($this->admin(), 'sanctum')
            ->patchJson("/api/office-payrolls/{$payroll->id}/status", ['status' => 'Embezzled'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('status');
    }

    public function test_the_status_endpoint_moves_a_record_through_the_workflow(): void
    {
        $payroll = $this->existingPayroll();

        $this->actingAs($this->admin(), 'sanctum')
            ->patchJson("/api/office-payrolls/{$payroll->id}/status", ['status' => 'Released'])
            ->assertOk();

        $this->assertSame('Released', $payroll->fresh()->status);
    }

    // --- Listing -----------------------------------------------------------

    public function test_listing_includes_the_employee_context_the_reports_need(): void
    {
        $this->existingPayroll();

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/office-payrolls')
            ->assertOk();

        // Sent with the payroll row so the frontend no longer has to download
        // every employee just to join against them in the browser.
        $response->assertJsonStructure([
            'data' => [['id', 'employee' => ['id', 'client_name', 'department_location', 'sss', 'tin']]],
        ]);
    }

    public function test_listing_can_be_filtered_by_status_and_period(): void
    {
        $admin = $this->admin();
        $first = $this->existingPayroll();
        $second = $this->existingPayroll([], ['pay_period_start' => '2026-11-01', 'pay_period_end' => '2026-11-15']);

        $first->update(['status' => 'Paid']);
        $second->update(['status' => 'Pending']);

        $byStatus = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/office-payrolls?status=Paid')->assertOk();
        $this->assertCount(1, $byStatus->json('data'));

        $byPeriod = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/office-payrolls?from=2026-11-01&to=2026-11-30')->assertOk();
        $this->assertCount(1, $byPeriod->json('data'));
    }

    // --- Deleting ----------------------------------------------------------

    public function test_deleting_a_payroll_record_archives_it(): void
    {
        $payroll = $this->existingPayroll();

        $this->actingAs($this->admin(), 'sanctum')
            ->deleteJson("/api/office-payrolls/{$payroll->id}")
            ->assertOk();

        // A soft delete: a payslip removed by mistake stays recoverable, and
        // the audit entry still points at a real row.
        $this->assertSoftDeleted('office_payrolls', ['id' => $payroll->id]);
    }

    public function test_an_archived_payroll_record_drops_out_of_the_listing(): void
    {
        $payroll = $this->existingPayroll();
        $payroll->delete();

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/office-payrolls')
            ->assertOk();

        $this->assertCount(0, $response->json('data'));
    }

    public function test_staff_cannot_delete_a_payroll_record(): void
    {
        $payroll = $this->existingPayroll();

        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->deleteJson("/api/office-payrolls/{$payroll->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('office_payrolls', ['id' => $payroll->id]);
    }

    /**
     * A stored payroll at a daily rate of 800.00 for 10 days worked.
     *
     * @param  array<string, mixed>  $inputs
     * @param  array<string, mixed>  $attributes
     */
    private function existingPayroll(array $inputs = [], array $attributes = []): OfficePayroll
    {
        $employee = Employee::factory()->withRate(800)->create();

        $computed = (new PayrollCalculator())->compute(
            (float) $employee->rate,
            (float) $employee->hourly_rate,
            array_merge(['total_days_worked' => 10], $inputs),
        );

        return OfficePayroll::create(array_merge($computed, [
            'employee_id' => $employee->id,
            'employee_name' => $employee->name,
            'employee_group' => $employee->group,
            'employee_code' => $employee->id_number,
            'position' => $employee->position,
            'pay_period_start' => '2026-10-01',
            'pay_period_end' => '2026-10-15',
            'mode_of_payment' => 'Cash',
            'status' => OfficePayroll::STATUS_PENDING,
        ], $attributes));
    }
}
