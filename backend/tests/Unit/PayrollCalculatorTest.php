<?php

namespace Tests\Unit;

use App\Services\PayrollCalculator;
use PHPUnit\Framework\TestCase;

/**
 * The payroll maths, pinned to hand-computed figures.
 *
 * These are the numbers that end up on someone's payslip, so every expectation
 * below is worked out longhand in the comments rather than derived from the code
 * under test.
 */
class PayrollCalculatorTest extends TestCase
{
    private PayrollCalculator $calculator;

    protected function setUp(): void
    {
        parent::setUp();

        $this->calculator = new PayrollCalculator();
    }

    public function test_hourly_rate_is_the_daily_rate_over_eight_hours(): void
    {
        $this->assertSame(100.00, PayrollCalculator::hourlyRateFromDaily(800.00));
        $this->assertSame(76.25, PayrollCalculator::hourlyRateFromDaily(610.00));

        // Rounded to centavos, not left as a repeating decimal.
        $this->assertSame(83.33, PayrollCalculator::hourlyRateFromDaily(666.67));
    }

    public function test_a_full_pay_period_computes_every_total(): void
    {
        // Daily 800.00 -> hourly 100.00, chosen so the arithmetic is checkable.
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 10,     // 10 x 800         = 8,000.00
            'total_hours_worked' => 4,     //  4 x 100         =   400.00
            'total_late_minutes' => 30,    // (100/60) x 30    =    50.00

            'regular_holiday_days' => 1,   //  1 x 800 x 2.00  = 1,600.00
            'sunday_rest_day_hours' => 8,  //  8 x 100 x 1.30  = 1,040.00

            'nd_ordinary_hours' => 2,      //  2 x 100 x 1.10  =   220.00

            'ot_regular_hours' => 5,       //  5 x 100 x 1.25  =   625.00

            'allowance_amount' => 1000,
            'ecola' => 250,
            'adjustment_1' => 100,
            'adjustment_2' => -50,         // corrections may be negative

            'sss_deduction' => 500,
            'philhealth_deduction' => 300,
            'pagibig_deduction' => 100,
            'sss_loan_deduction' => 250,
            'others_deduction' => 25,
        ]);

        // Earnings
        $this->assertSame(8400.00, $result['basic_salary']);   // 8,000 + 400
        $this->assertSame(2640.00, $result['holiday_pay']);    // 1,600 + 1,040
        $this->assertSame(220.00, $result['night_diff_pay']);
        $this->assertSame(625.00, $result['overtime_pay']);

        // 8,400 + 2,640 + 220 + 625 + 1,000 + 250 + 100 - 50
        $this->assertSame(13185.00, $result['gross_pay']);

        // Deductions: 50 late + 500 + 300 + 100 + 250 + 25
        $this->assertSame(50.00, $result['late_deduction']);
        $this->assertSame(1225.00, $result['total_deductions']);

        // 13,185.00 - 1,225.00
        $this->assertSame(11960.00, $result['net_pay']);
    }

    public function test_employer_shares_are_derived_from_the_employee_shares(): void
    {
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 1,
            'sss_deduction' => 500,
            'philhealth_deduction' => 300,
            'pagibig_deduction' => 100,
        ]);

        // Placeholder multipliers: SSS x2, PhilHealth x1, Pag-IBIG x1.
        // See the note on the constants in PayrollCalculator.
        $this->assertSame(1000.00, $result['sss_employer_share']);
        $this->assertSame(300.00, $result['philhealth_employer_share']);
        $this->assertSame(100.00, $result['pagibig_employer_share']);

        // Employer shares are an employer cost, never deducted from the worker.
        $this->assertSame(900.00, $result['total_deductions']);
    }

    public function test_every_holiday_premium_uses_its_documented_multiplier(): void
    {
        // One day of each premium type at a 1,000.00 daily rate, so each
        // component reads directly as its multiplier x 1,000.
        $result = $this->calculator->compute(1000.00, 125.00, [
            'total_days_worked' => 0,
            'sunday_rest_day_days' => 1,            // 1.30 -> 1,300
            'special_day_days' => 1,                // 1.30 -> 1,300
            'special_day_rest_day_days' => 1,       // 1.50 -> 1,500
            'regular_holiday_days' => 1,            // 2.00 -> 2,000
            'regular_holiday_rest_day_days' => 1,   // 2.60 -> 2,600
        ]);

        $this->assertSame(8700.00, $result['holiday_pay']);
        $this->assertSame(8700.00, $result['gross_pay']);
    }

    public function test_every_overtime_premium_uses_its_documented_multiplier(): void
    {
        // One hour of each OT type at a 100.00 hourly rate.
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 0,
            'ot_regular_hours' => 1,              // 1.25 -> 125
            'ot_rest_day_hours' => 1,             // 1.69 -> 169
            'ot_special_day_hours' => 1,          // 1.69 -> 169
            'ot_special_rest_day_hours' => 1,     // 1.95 -> 195
            'ot_regular_holiday_hours' => 1,      // 2.60 -> 260
        ]);

        $this->assertSame(918.00, $result['overtime_pay']);
    }

    public function test_every_night_differential_premium_uses_its_documented_multiplier(): void
    {
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 0,
            'nd_ordinary_hours' => 1,           // 1.10 -> 110
            'nd_rest_special_hours' => 1,       // 1.43 -> 143
            'nd_regular_holiday_hours' => 1,    // 2.20 -> 220
        ]);

        $this->assertSame(473.00, $result['night_diff_pay']);
    }

    public function test_missing_inputs_are_treated_as_zero(): void
    {
        $result = $this->calculator->compute(800.00, 100.00, []);

        $this->assertSame(0.00, $result['basic_salary']);
        $this->assertSame(0.00, $result['gross_pay']);
        $this->assertSame(0.00, $result['total_deductions']);
        $this->assertSame(0.00, $result['net_pay']);
    }

    public function test_null_and_empty_string_inputs_are_treated_as_zero(): void
    {
        // The payroll form posts empty strings for untouched fields; the global
        // ConvertEmptyStringsToNull middleware turns those into null.
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 5,
            'total_hours_worked' => null,
            'ot_regular_hours' => '',
            'sss_deduction' => null,
        ]);

        $this->assertSame(4000.00, $result['basic_salary']);
        $this->assertSame(4000.00, $result['net_pay']);
    }

    public function test_net_pay_may_go_negative_when_deductions_exceed_earnings(): void
    {
        // Documents current behaviour: the figure is not clamped at zero. A
        // negative net is a data-entry signal the operator needs to see, not
        // something to silently hide.
        $result = $this->calculator->compute(800.00, 100.00, [
            'total_days_worked' => 1,       // 800.00 gross
            'sss_loan_deduction' => 1000,
        ]);

        $this->assertSame(800.00, $result['gross_pay']);
        $this->assertSame(-200.00, $result['net_pay']);
    }

    public function test_results_are_rounded_to_centavos(): void
    {
        // 7 minutes late at a 76.25 hourly rate: (76.25/60) x 7 = 8.895833...
        $result = $this->calculator->compute(610.00, 76.25, [
            'total_days_worked' => 1,
            'total_late_minutes' => 7,
        ]);

        $this->assertSame(8.90, $result['late_deduction']);
        $this->assertSame(601.10, $result['net_pay']); // 610.00 - 8.90
    }

    public function test_the_rates_the_period_was_computed_at_are_returned_for_storage(): void
    {
        $result = $this->calculator->compute(950.50, 118.81, [
            'total_days_worked' => 1,
        ]);

        // Stored on the payroll row so a later rate change cannot retroactively
        // alter what a historical period was priced at.
        $this->assertSame(950.50, $result['daily_rate']);
        $this->assertSame(118.81, $result['hourly_rate']);
    }
}
