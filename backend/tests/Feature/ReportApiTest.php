<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Models\User;
use App\Services\Reports\ClientYearSummaryReport;
use App\Services\Reports\ThirteenthMonthReport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The three cross-period reports.
 *
 * The 13th month figures here are hand-computed from Presidential Decree 851 —
 * total basic salary earned in the year divided by twelve — because this is a
 * statutory payment and "whatever the code currently returns" is not an
 * acceptable definition of correct.
 */
class ReportApiTest extends TestCase
{
    use RefreshDatabase;

    private function reader(): User
    {
        return User::factory()->withPermissions(['reports.view'])->create();
    }

    private function employee(array $attributes = []): Employee
    {
        return Employee::factory()->create(array_merge([
            'rate' => 500,
            'hourly_rate' => 62.5,
        ], $attributes));
    }

    /**
     * A payroll record with only the fields these reports read, so each test
     * states the figures it depends on and nothing else.
     */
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
            'basic_salary' => 0,
            'gross_pay' => 0,
            'total_deductions' => 0,
            'net_pay' => 0,
            'status' => OfficePayroll::STATUS_PENDING,
        ], $attributes));
    }

    /* ---------------------------------------------------------------------- */
    /* Access                                                                 */
    /* ---------------------------------------------------------------------- */

    public function test_reports_need_their_own_ability(): void
    {
        // Payroll access is not report access: these show a whole year of
        // figures for every employee at once.
        $user = User::factory()->withPermissions(['payroll.view', 'payroll.manage'])->create();

        foreach (['options', 'thirteenth-month?year=2026', 'client-summary?year=2026'] as $path) {
            $this->actingAs($user, 'sanctum')
                ->getJson("/api/reports/{$path}")
                ->assertForbidden();
        }
    }

    public function test_the_reader_ability_opens_every_report(): void
    {
        $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->assertSuccessful();
    }

    public function test_reports_require_authentication(): void
    {
        $this->getJson('/api/reports/options')->assertUnauthorized();
    }

    /* ---------------------------------------------------------------------- */
    /* 13th month                                                             */
    /* ---------------------------------------------------------------------- */

    public function test_a_full_year_of_basic_pay_divided_by_twelve(): void
    {
        $employee = $this->employee(['name' => 'Full Year']);

        // 24 semi-monthly periods at ₱6,000 basic = ₱144,000 for the year.
        for ($month = 1; $month <= 12; $month++) {
            $this->payroll($employee, sprintf('2026-%02d-15', $month), ['basic_salary' => 6000]);
            $this->payroll($employee, sprintf('2026-%02d-28', $month), ['basic_salary' => 6000]);
        }

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->assertSuccessful()
            ->json('rows.0');

        $this->assertEquals(144000, $row['basic_earned']);
        // 144,000 ÷ 12 = 12,000, which is one month's basic pay — the sanity
        // check on the whole formula.
        $this->assertEquals(12000, $row['thirteenth_month']);
        $this->assertSame(12, $row['months_covered']);
        $this->assertFalse($row['is_partial_year']);
    }

    public function test_half_a_year_gives_half_a_share_not_a_full_one(): void
    {
        $employee = $this->employee(['name' => 'Joined In July']);

        // Six months at ₱12,000 basic = ₱72,000.
        for ($month = 7; $month <= 12; $month++) {
            $this->payroll($employee, sprintf('2026-%02d-28', $month), ['basic_salary' => 12000]);
        }

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('rows.0');

        // 72,000 ÷ 12 = 6,000: half of the 12,000 a full year would earn.
        // Dividing by the six months actually worked would wrongly pay 12,000.
        $this->assertEquals(6000, $row['thirteenth_month']);
        $this->assertSame(6, $row['months_covered']);
        $this->assertTrue($row['is_partial_year']);
    }

    public function test_tardiness_comes_out_of_the_basis_by_default(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-03-15', ['basic_salary' => 12000, 'late_deduction' => 1200]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('rows.0');

        $this->assertEquals(12000, $row['basic_earned']);
        $this->assertEquals(1200, $row['tardiness']);
        $this->assertEquals(10800, $row['basis']);
        $this->assertEquals(900, $row['thirteenth_month']);
    }

    public function test_tardiness_can_be_left_in_the_basis(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-03-15', ['basic_salary' => 12000, 'late_deduction' => 1200]);

        $response = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026&deduct_tardiness=0');

        $this->assertEquals(12000, $response->json('rows.0.basis'));
        $this->assertEquals(1000, $response->json('rows.0.thirteenth_month'));
        $this->assertFalse($response->json('meta.deduct_tardiness'));
    }

    public function test_overtime_holiday_night_differential_and_allowances_are_excluded(): void
    {
        // PD 851 counts basic salary only. If any of these leaked into the
        // basis, every 13th month in the country computed by this system would
        // be too high.
        $employee = $this->employee();
        $this->payroll($employee, '2026-05-15', [
            'basic_salary' => 12000,
            'overtime_pay' => 5000,
            'holiday_pay' => 4000,
            'night_diff_pay' => 3000,
            'allowance_amount' => 2000,
            'ecola' => 1500,
            'adjustment_1' => 900,
            'adjustment_2' => 600,
            'gross_pay' => 29000,
        ]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('rows.0');

        $this->assertEquals(12000, $row['basic_earned']);
        $this->assertEquals(1000, $row['thirteenth_month']);
    }

    public function test_only_the_requested_year_counts(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2025-12-28', ['basic_salary' => 60000]);
        $this->payroll($employee, '2026-01-15', ['basic_salary' => 12000]);

        $this->assertEquals(
            1000,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/thirteenth-month?year=2026')
                ->json('rows.0.thirteenth_month'),
        );
    }

    public function test_an_archived_employee_still_appears(): void
    {
        // They worked that year and are owed for it; archiving them afterwards
        // does not change that.
        $employee = $this->employee(['name' => 'Since Left']);
        $this->payroll($employee, '2026-04-15', ['basic_salary' => 12000]);
        $employee->delete();

        $this->assertSame(
            'Since Left',
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/thirteenth-month?year=2026')
                ->json('rows.0.employee_name'),
        );
    }

    public function test_an_archived_payroll_record_does_not_count(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-04-15', ['basic_salary' => 12000]);
        $this->payroll($employee, '2026-04-30', ['basic_salary' => 99000])->delete();

        $this->assertEquals(
            1000,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/thirteenth-month?year=2026')
                ->json('rows.0.thirteenth_month'),
        );
    }

    public function test_tardiness_beyond_basic_pay_never_produces_a_negative(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-02-15', ['basic_salary' => 500, 'late_deduction' => 900]);

        $this->assertEquals(
            0,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/thirteenth-month?year=2026')
                ->json('rows.0.thirteenth_month'),
        );
    }

    public function test_the_ninety_thousand_tax_ceiling_is_flagged_not_withheld(): void
    {
        $employee = $this->employee();
        // ₱1,200,000 basic for the year → ₱100,000, which is ₱10,000 over.
        $this->payroll($employee, '2026-06-15', ['basic_salary' => 1200000]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('rows.0');

        $this->assertEquals(100000, $row['thirteenth_month']);
        $this->assertTrue($row['is_taxable']);
        $this->assertEquals(10000, $row['taxable_excess']);
        $this->assertEquals(
            ThirteenthMonthReport::TAX_EXEMPT_CEILING,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/thirteenth-month?year=2026')
                ->json('meta.tax_exempt_ceiling'),
        );
    }

    public function test_an_amount_at_the_ceiling_exactly_is_not_taxable(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-06-15', ['basic_salary' => 1080000]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('rows.0');

        $this->assertEquals(90000, $row['thirteenth_month']);
        $this->assertFalse($row['is_taxable']);
    }

    public function test_the_report_can_be_narrowed_to_one_client(): void
    {
        $pizza = $this->employee(['name' => 'At Pizza', 'client_name' => 'Pizza Hut']);
        $other = $this->employee(['name' => 'Elsewhere', 'client_name' => 'Jollibee']);

        $this->payroll($pizza, '2026-03-15', ['basic_salary' => 12000]);
        $this->payroll($other, '2026-03-15', ['basic_salary' => 24000]);

        $rows = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026&client=Pizza+Hut')
            ->json('rows');

        $this->assertCount(1, $rows);
        $this->assertSame('At Pizza', $rows[0]['employee_name']);
    }

    public function test_totals_add_up_across_employees(): void
    {
        $a = $this->employee();
        $b = $this->employee();
        $this->payroll($a, '2026-03-15', ['basic_salary' => 12000]);
        $this->payroll($b, '2026-03-15', ['basic_salary' => 24000]);

        $totals = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=2026')
            ->json('totals');

        $this->assertSame(2, $totals['employees']);
        $this->assertEquals(36000, $totals['basic_earned']);
        $this->assertEquals(3000, $totals['thirteenth_month']);
    }

    public function test_the_year_is_required_and_bounded(): void
    {
        $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month')
            ->assertStatus(422)
            ->assertJsonValidationErrors('year');

        $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/thirteenth-month?year=1066')
            ->assertStatus(422);
    }

    /* ---------------------------------------------------------------------- */
    /* Deduction ledger                                                       */
    /* ---------------------------------------------------------------------- */

    public function test_deductions_are_totalled_per_employee_and_per_type(): void
    {
        $employee = $this->employee(['name' => 'Has Loans']);

        $this->payroll($employee, '2026-01-15', [
            'gbond_deduction' => 200,
            'sss_loan_deduction' => 300,
            'total_deductions' => 500,
        ]);
        $this->payroll($employee, '2026-01-31', [
            'gbond_deduction' => 200,
            'sss_loan_deduction' => 300,
            'total_deductions' => 500,
        ]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/deductions?from=2026-01-01&to=2026-12-31')
            ->assertSuccessful()
            ->json('rows.0');

        $this->assertEquals(400, $row['amounts']['gbond_deduction']);
        $this->assertEquals(600, $row['amounts']['sss_loan_deduction']);
        $this->assertEquals(1000, $row['total']);
        $this->assertSame(2, $row['periods']);
    }

    public function test_tardiness_is_reported_apart_from_what_was_collected(): void
    {
        // Lateness reduces pay but is not money paid toward a loan, so folding
        // it into the total would overstate what has been paid off.
        $employee = $this->employee();
        $this->payroll($employee, '2026-02-15', [
            'sss_loan_deduction' => 300,
            'late_deduction' => 150,
            'total_deductions' => 450,
        ]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/deductions?from=2026-01-01&to=2026-12-31')
            ->json('rows.0');

        $this->assertEquals(300, $row['total']);
        $this->assertEquals(150, $row['tardiness']);
        $this->assertEquals(450, $row['total_deductions']);
    }

    public function test_employees_with_nothing_deducted_are_left_out(): void
    {
        $this->payroll($this->employee(), '2026-02-15', ['basic_salary' => 5000]);

        $this->assertCount(
            0,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/deductions?from=2026-01-01&to=2026-12-31')
                ->json('rows'),
        );
    }

    public function test_the_range_is_respected(): void
    {
        $employee = $this->employee();
        $this->payroll($employee, '2026-01-15', ['gbond_deduction' => 200]);
        $this->payroll($employee, '2026-06-15', ['gbond_deduction' => 500]);

        $this->assertEquals(
            200,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/deductions?from=2026-01-01&to=2026-03-31')
                ->json('rows.0.amounts.gbond_deduction'),
        );
    }

    public function test_a_backwards_range_is_rejected(): void
    {
        $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/deductions?from=2026-06-01&to=2026-01-01')
            ->assertStatus(422)
            ->assertJsonValidationErrors('to');
    }

    public function test_one_employees_detail_shows_a_running_total(): void
    {
        $employee = $this->employee(['name' => 'Paying Off']);
        $this->payroll($employee, '2026-01-15', ['sss_loan_deduction' => 300]);
        $this->payroll($employee, '2026-01-31', ['sss_loan_deduction' => 300]);
        $this->payroll($employee, '2026-02-15', ['sss_loan_deduction' => 300]);

        $body = $this->actingAs($this->reader(), 'sanctum')
            ->getJson("/api/reports/deductions/{$employee->id}?from=2026-01-01&to=2026-12-31")
            ->assertSuccessful()
            ->json();

        $this->assertSame('Paying Off', $body['employee_name']);
        $this->assertCount(3, $body['rows']);
        // The point of the detail: how much had been collected by each date.
        $this->assertEquals(300, $body['rows'][0]['running']['sss_loan_deduction']);
        $this->assertEquals(600, $body['rows'][1]['running']['sss_loan_deduction']);
        $this->assertEquals(900, $body['rows'][2]['running']['sss_loan_deduction']);
        $this->assertEquals(900, $body['running']['sss_loan_deduction']);
    }

    public function test_the_ledger_labels_every_column_it_reports(): void
    {
        $meta = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/deductions?from=2026-01-01&to=2026-12-31')
            ->json('meta');

        foreach ($meta['columns'] as $column) {
            $this->assertArrayHasKey($column, $meta['labels']);
            $this->assertNotEmpty($meta['labels'][$column]);
        }
    }

    /* ---------------------------------------------------------------------- */
    /* Client year summary                                                    */
    /* ---------------------------------------------------------------------- */

    public function test_a_year_is_summarised_per_client(): void
    {
        $pizza = $this->employee(['client_name' => 'Pizza Hut']);
        $pizza2 = $this->employee(['client_name' => 'Pizza Hut']);
        $jollibee = $this->employee(['client_name' => 'Jollibee']);

        foreach ([$pizza, $pizza2] as $employee) {
            $this->payroll($employee, '2026-03-15', [
                'basic_salary' => 10000, 'gross_pay' => 10000,
                'total_deductions' => 1000, 'net_pay' => 9000,
            ]);
        }

        $this->payroll($jollibee, '2026-03-15', [
            'basic_salary' => 5000, 'gross_pay' => 5000,
            'total_deductions' => 500, 'net_pay' => 4500,
        ]);

        $rows = collect(
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/client-summary?year=2026')
                ->assertSuccessful()
                ->json('rows')
        )->keyBy('client_name');

        $this->assertEquals(2, $rows['Pizza Hut']['headcount']);
        $this->assertEquals(20000, $rows['Pizza Hut']['gross_pay']);
        $this->assertEquals(18000, $rows['Pizza Hut']['net_pay']);
        $this->assertEquals(1, $rows['Jollibee']['headcount']);
    }

    public function test_employer_share_sits_on_top_of_gross_not_inside_it(): void
    {
        // The figure a client is billed from. Reading it off net, or off gross
        // alone, undercharges by the employer's own contributions.
        $employee = $this->employee(['client_name' => 'Pizza Hut']);

        $this->payroll($employee, '2026-03-15', [
            'basic_salary' => 10000,
            'gross_pay' => 10000,
            'sss_deduction' => 500,
            'philhealth_deduction' => 250,
            'pagibig_deduction' => 100,
            'sss_employer_share' => 1000,
            'philhealth_employer_share' => 250,
            'pagibig_employer_share' => 100,
            'total_deductions' => 850,
            'net_pay' => 9150,
        ]);

        $row = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/client-summary?year=2026')
            ->json('rows.0');

        $this->assertEquals(10000, $row['gross_pay']);
        $this->assertEquals(9150, $row['net_pay']);
        $this->assertEquals(1350, $row['employer_share_total']);
        $this->assertEquals(11350, $row['total_cost']);
        $this->assertEquals(11350, $row['average_cost_per_head']);
    }

    public function test_payroll_with_no_client_is_grouped_rather_than_dropped(): void
    {
        $employee = $this->employee(['client_name' => null]);
        $this->payroll($employee, '2026-03-15', ['gross_pay' => 7000, 'net_pay' => 7000]);

        $this->assertSame(
            ClientYearSummaryReport::UNASSIGNED,
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/client-summary?year=2026')
                ->json('rows.0.client_name'),
        );
    }

    public function test_each_client_carries_a_month_by_month_series(): void
    {
        $employee = $this->employee(['client_name' => 'Pizza Hut']);
        $this->payroll($employee, '2026-01-15', ['gross_pay' => 5000, 'net_pay' => 5000]);
        $this->payroll($employee, '2026-01-31', ['gross_pay' => 5000, 'net_pay' => 5000]);
        $this->payroll($employee, '2026-02-15', ['gross_pay' => 8000, 'net_pay' => 8000]);

        $months = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/client-summary?year=2026')
            ->json('rows.0.months');

        $this->assertCount(2, $months);
        $this->assertSame('2026-01', $months[0]['month']);
        $this->assertEquals(10000, $months[0]['gross_pay']);
        $this->assertSame('2026-02', $months[1]['month']);
        $this->assertEquals(8000, $months[1]['gross_pay']);
    }

    public function test_clients_are_ordered_by_what_they_cost(): void
    {
        $small = $this->employee(['client_name' => 'Small Client']);
        $big = $this->employee(['client_name' => 'Big Client']);

        $this->payroll($small, '2026-03-15', ['gross_pay' => 5000, 'net_pay' => 5000]);
        $this->payroll($big, '2026-03-15', ['gross_pay' => 50000, 'net_pay' => 50000]);

        $rows = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/client-summary?year=2026')
            ->json('rows');

        $this->assertSame('Big Client', $rows[0]['client_name']);
    }

    /* ---------------------------------------------------------------------- */
    /* Options                                                                */
    /* ---------------------------------------------------------------------- */

    public function test_options_offer_only_years_there_is_payroll_for(): void
    {
        $employee = $this->employee(['client_name' => 'Pizza Hut']);
        $this->payroll($employee, '2025-03-15');
        $this->payroll($employee, '2026-03-15');

        $data = $this->actingAs($this->reader(), 'sanctum')
            ->getJson('/api/reports/options')
            ->assertSuccessful()
            ->json('data');

        $this->assertSame([2026, 2025], $data['years']);
        $this->assertContains('Pizza Hut', $data['clients']);
    }

    public function test_options_fall_back_to_this_year_when_there_is_no_payroll(): void
    {
        $this->assertSame(
            [(int) date('Y')],
            $this->actingAs($this->reader(), 'sanctum')
                ->getJson('/api/reports/options')
                ->json('data.years'),
        );
    }
}
