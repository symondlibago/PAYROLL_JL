<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Models\User;
use App\Services\PayrollCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EmployeeApiTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->admin()->create();
    }

    private function staff(): User
    {
        return User::factory()->staff()->create();
    }

    // --- Access control ----------------------------------------------------

    public function test_employee_data_is_not_readable_without_a_token(): void
    {
        Employee::factory()->create();

        // This endpoint used to be fully public, exposing names, addresses,
        // SSS/PhilHealth/Pag-IBIG/TIN numbers and bank account numbers.
        $this->getJson('/api/employees')->assertUnauthorized();
    }

    public function test_employees_cannot_be_created_without_a_token(): void
    {
        $this->postJson('/api/employees', ['name' => 'Intruder'])->assertUnauthorized();
    }

    public function test_employees_cannot_be_deleted_without_a_token(): void
    {
        $employee = Employee::factory()->create();

        $this->deleteJson("/api/employees/{$employee->id}")->assertUnauthorized();
        $this->assertDatabaseHas('employees', ['id' => $employee->id]);
    }

    public function test_staff_can_read_but_not_write(): void
    {
        $employee = Employee::factory()->create();
        $staff = $this->staff();

        $this->actingAs($staff, 'sanctum')->getJson('/api/employees')->assertOk();

        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Nope',
                'position' => 'Clerk',
                'status' => 'Office',
                'rate' => 800,
            ])
            ->assertForbidden();

        $this->actingAs($staff, 'sanctum')
            ->deleteJson("/api/employees/{$employee->id}")
            ->assertForbidden();
    }

    // --- Reading -----------------------------------------------------------

    public function test_the_status_filter_is_applied(): void
    {
        Employee::factory()->count(3)->office()->create();
        Employee::factory()->count(2)->site()->create();

        // This filter was previously ignored, so the office payroll screen was
        // offered site-based employees in its picker.
        $response = $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/employees?status=Office')
            ->assertOk();

        $this->assertCount(3, $response->json('data'));
    }

    public function test_employees_can_be_searched_by_name_or_id_number(): void
    {
        Employee::factory()->create(['name' => 'Juan Dela Cruz', 'id_number' => 'EMP-1001']);
        Employee::factory()->create(['name' => 'Maria Santos', 'id_number' => 'EMP-1002']);

        $admin = $this->admin();

        $byName = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/employees?search=Maria')->assertOk();
        $this->assertCount(1, $byName->json('data'));

        $byId = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/employees?search=EMP-1001')->assertOk();
        $this->assertCount(1, $byId->json('data'));
    }

    // --- Writing -----------------------------------------------------------

    public function test_an_admin_can_create_an_employee(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
                'id_number' => 'EMP-2001',
            ])
            ->assertCreated()
            ->assertJson(['success' => true]);

        $this->assertDatabaseHas('employees', [
            'name' => 'Juan Dela Cruz',
            'id_number' => 'EMP-2001',
        ]);
    }

    public function test_the_hourly_rate_is_derived_from_the_daily_rate(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
            ])
            ->assertCreated();

        $employee = Employee::firstOrFail();
        $this->assertSame('100.00', (string) $employee->hourly_rate);
    }

    public function test_the_hourly_rate_cannot_be_set_directly(): void
    {
        // Accepting it as input would let the two rates disagree.
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
                'hourly_rate' => 9999,
            ])
            ->assertCreated();

        $this->assertSame('100.00', (string) Employee::firstOrFail()->hourly_rate);
    }

    public function test_the_hourly_rate_is_recalculated_when_the_daily_rate_changes(): void
    {
        $employee = Employee::factory()->withRate(800)->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/employees/{$employee->id}", ['rate' => 1600])
            ->assertOk();

        $this->assertSame('200.00', (string) $employee->fresh()->hourly_rate);
    }

    public function test_creating_an_employee_validates_its_input(): void
    {
        // Previously an invalid payload produced a silent failure in the UI:
        // monthly_rate was required by the API but not by the form.
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', ['name' => ''])
            ->assertStatus(422)
            ->assertJson(['success' => false])
            ->assertJsonValidationErrors(['name', 'position', 'status', 'rate']);
    }

    public function test_monthly_rate_is_optional(): void
    {
        // The form never required it, so the API must not either.
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
            ])
            ->assertCreated();
    }

    public function test_duplicate_id_numbers_are_rejected(): void
    {
        Employee::factory()->create(['id_number' => 'EMP-3001']);

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Someone Else',
                'position' => 'Clerk',
                'status' => 'Office',
                'rate' => 800,
                'id_number' => 'EMP-3001',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('id_number');
    }

    public function test_updating_an_employee_validates_its_input(): void
    {
        $employee = Employee::factory()->create();

        // This endpoint previously had no validation at all.
        $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/employees/{$employee->id}", ['rate' => -5])
            ->assertStatus(422)
            ->assertJsonValidationErrors('rate');
    }

    public function test_an_unknown_employee_returns_404(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/employees/99999')
            ->assertNotFound();
    }

    // --- Deleting ----------------------------------------------------------

    public function test_deleting_an_employee_archives_them_rather_than_destroying_the_row(): void
    {
        $employee = Employee::factory()->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->deleteJson("/api/employees/{$employee->id}")
            ->assertOk();

        $this->assertSoftDeleted('employees', ['id' => $employee->id]);
    }

    public function test_an_archived_employee_drops_out_of_the_default_listing(): void
    {
        $kept = Employee::factory()->create(['name' => 'Still Here']);
        $archived = Employee::factory()->create(['name' => 'Archived One']);
        $archived->delete();

        $admin = $this->admin();

        $active = $this->actingAs($admin, 'sanctum')->getJson('/api/employees')->assertOk();
        $this->assertCount(1, $active->json('data'));
        $this->assertSame($kept->id, $active->json('data.0.id'));

        $onlyArchived = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/employees?archived=1')->assertOk();
        $this->assertCount(1, $onlyArchived->json('data'));
        $this->assertSame($archived->id, $onlyArchived->json('data.0.id'));
    }

    public function test_archiving_an_employee_keeps_their_payroll_history(): void
    {
        $employee = Employee::factory()->withRate(800)->create();
        $this->givePayrollTo($employee);

        // office_payrolls.employee_id cascades on a real delete, so a hard
        // delete would silently erase every payslip they had ever been issued.
        // A soft delete is an UPDATE, so the cascade never fires.
        $this->actingAs($this->admin(), 'sanctum')
            ->deleteJson("/api/employees/{$employee->id}")
            ->assertOk();

        $this->assertSoftDeleted('employees', ['id' => $employee->id]);
        $this->assertDatabaseCount('office_payrolls', 1);
    }

    public function test_an_archived_employee_can_be_restored(): void
    {
        $employee = Employee::factory()->create();
        $employee->delete();

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson("/api/employees/{$employee->id}/restore")
            ->assertOk();

        $this->assertDatabaseHas('employees', ['id' => $employee->id, 'deleted_at' => null]);
    }

    public function test_a_payslip_still_resolves_its_employee_after_archiving(): void
    {
        $employee = Employee::factory()->withRate(800)->create(['name' => 'Juan Dela Cruz']);
        $this->givePayrollTo($employee);
        $employee->delete();

        // The payroll listing joins the employee for the report generators; if
        // that relation excluded archived rows, historical payslips would lose
        // their government IDs and bank details.
        $response = $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/office-payrolls')
            ->assertOk();

        $this->assertNotNull($response->json('data.0.employee'));
        $this->assertSame($employee->id, $response->json('data.0.employee.id'));
    }

    private function givePayrollTo(Employee $employee): OfficePayroll
    {
        $computed = (new PayrollCalculator())->compute(
            (float) $employee->rate,
            (float) $employee->hourly_rate,
            ['total_days_worked' => 10],
        );

        return OfficePayroll::create(array_merge($computed, [
            'employee_id' => $employee->id,
            'employee_name' => $employee->name,
            'position' => $employee->position,
            'pay_period_start' => '2026-10-01',
            'pay_period_end' => '2026-10-15',
        ]));
    }
}
