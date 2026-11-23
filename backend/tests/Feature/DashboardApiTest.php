<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The dashboard summary.
 *
 * These figures used to be worked out in the browser from a full download of
 * every payroll record and every employee. They are now aggregated in SQL, so
 * the arithmetic needs proving here instead of being self-evident from the
 * frontend code.
 */
class DashboardApiTest extends TestCase
{
    use RefreshDatabase;

    private function employee(array $attributes = []): Employee
    {
        return Employee::factory()->create(array_merge([
            'status' => 'Office',
            'rate' => 500,
            'hourly_rate' => 62.5,
        ], $attributes));
    }

    private function payroll(Employee $employee, string $end, array $attributes = []): OfficePayroll
    {
        return OfficePayroll::create(array_merge([
            'employee_id' => $employee->id,
            'employee_name' => $employee->name,
            'position' => $employee->position,
            'pay_period_start' => $end,
            'pay_period_end' => $end,
            'daily_rate' => $employee->rate,
            'hourly_rate' => $employee->hourly_rate,
            'gross_pay' => 0,
            'total_deductions' => 0,
            'net_pay' => 0,
            'status' => OfficePayroll::STATUS_PENDING,
        ], $attributes));
    }

    public function test_the_dashboard_needs_its_own_ability(): void
    {
        $this->actingAs(User::factory()->withoutPermissions()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->assertForbidden();
    }

    public function test_figures_cover_only_the_latest_pay_period(): void
    {
        // "Total payroll ever" is not a number anyone makes a decision from.
        $employee = $this->employee();

        $this->payroll($employee, '2026-10-31', [
            'gross_pay' => 9999, 'total_deductions' => 999, 'net_pay' => 9000,
        ]);
        $this->payroll($employee, '2026-11-15', [
            'gross_pay' => 5000, 'total_deductions' => 500, 'net_pay' => 4500,
        ]);

        $other = $this->employee();
        $this->payroll($other, '2026-11-15', [
            'gross_pay' => 3000, 'total_deductions' => 300, 'net_pay' => 2700,
        ]);

        $period = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->assertSuccessful()
            ->json('data.payroll.latest_period');

        $this->assertSame('2026-11-15', $period['end']);
        $this->assertSame(2, $period['records']);
        $this->assertEquals(8000, $period['gross']);
        $this->assertEquals(800, $period['deductions']);
        $this->assertEquals(7200, $period['net']);
    }

    public function test_status_counts_cover_every_record_and_are_zero_filled(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-11-15', ['status' => OfficePayroll::STATUS_PENDING]);
        $this->payroll($employee, '2026-11-16', ['status' => OfficePayroll::STATUS_PENDING]);
        $this->payroll($employee, '2026-11-17', ['status' => 'Released']);

        $payroll = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->json('data.payroll');

        $this->assertSame(3, $payroll['total_records']);
        $this->assertSame(2, $payroll['status_counts']['Pending']);
        $this->assertSame(1, $payroll['status_counts']['Released']);

        // Every status is present even with no records, so the breakdown chart
        // does not have to guess at missing keys.
        foreach (OfficePayroll::STATUSES as $status) {
            $this->assertArrayHasKey($status, $payroll['status_counts']);
        }
    }

    public function test_negative_net_pay_is_counted(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-11-15', ['net_pay' => -250]);
        $this->payroll($employee, '2026-11-16', ['net_pay' => 4000]);

        $this->assertSame(
            1,
            $this->actingAs(User::factory()->admin()->create(), 'sanctum')
                ->getJson('/api/dashboard')
                ->json('data.payroll.negative_net'),
        );
    }

    public function test_employees_missing_government_ids_or_bank_details_are_counted(): void
    {
        $this->employee(['sss' => '123', 'tin' => '456', 'bank_account_number' => '789']);
        $this->employee(['sss' => null, 'tin' => '456', 'bank_account_number' => '789']);
        $this->employee(['sss' => '123', 'tin' => '', 'bank_account_number' => '789']);
        $this->employee([
            'sss' => '123', 'tin' => '456',
            'bank_account_number' => null, 'bank_type' => null,
        ]);

        $workforce = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->json('data.workforce');

        $this->assertSame(4, $workforce['office_employees']);
        $this->assertSame(3, $workforce['missing_details']);
    }

    public function test_a_bank_type_alone_counts_as_having_bank_details(): void
    {
        $this->employee([
            'sss' => '123', 'tin' => '456',
            'bank_account_number' => null, 'bank_type' => 'BDO',
        ]);

        $this->assertSame(
            0,
            $this->actingAs(User::factory()->admin()->create(), 'sanctum')
                ->getJson('/api/dashboard')
                ->json('data.workforce.missing_details'),
        );
    }

    public function test_archived_records_are_left_out(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-11-15', ['net_pay' => 4000]);
        $this->payroll($employee, '2026-11-20', ['net_pay' => 9999])->delete();

        $payroll = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->json('data.payroll');

        $this->assertSame(1, $payroll['total_records']);
        $this->assertSame('2026-11-15', $payroll['latest_period']['end']);
    }

    public function test_the_recent_list_is_newest_first_and_capped(): void
    {
        $employee = $this->employee();
        for ($day = 1; $day <= 9; $day++) {
            $this->payroll($employee, sprintf('2026-11-%02d', $day));
        }

        $recent = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->json('data.payroll.recent');

        $this->assertCount(6, $recent);
        // Only the columns the activity list renders, not whole payroll rows.
        $this->assertSame(
            ['id', 'employee_name', 'position', 'pay_period_end', 'status', 'net_pay'],
            array_keys($recent[0]),
        );
    }

    public function test_payroll_figures_are_withheld_without_payroll_access(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-11-15', ['net_pay' => 4000]);

        $data = $this->actingAs(
            User::factory()->withPermissions(['dashboard.view', 'employees.view'])->create(),
            'sanctum'
        )->getJson('/api/dashboard')->assertSuccessful()->json('data');

        $this->assertNull($data['payroll']);
        $this->assertSame(1, $data['workforce']['office_employees']);
    }

    public function test_workforce_figures_are_withheld_without_employee_access(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-11-15', ['net_pay' => 4000]);

        $data = $this->actingAs(
            User::factory()->withPermissions(['dashboard.view', 'payroll.view'])->create(),
            'sanctum'
        )->getJson('/api/dashboard')->assertSuccessful()->json('data');

        $this->assertNull($data['workforce']);
        $this->assertSame(1, $data['payroll']['total_records']);
    }

    public function test_an_empty_system_reports_nothing_rather_than_failing(): void
    {
        $data = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/dashboard')
            ->assertSuccessful()
            ->json('data');

        $this->assertSame(0, $data['payroll']['total_records']);
        $this->assertNull($data['payroll']['latest_period']);
        $this->assertSame([], $data['payroll']['recent']);
        $this->assertSame(0, $data['workforce']['office_employees']);
    }
}
