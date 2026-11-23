<?php

namespace App\Services;

/**
 * Single source of truth for office payroll computation.
 *
 * Every premium multiplier used by the system lives here as a named constant so
 * that the rates can be audited in one place instead of being scattered through
 * controllers and UI code. The frontend mirrors these values in
 * `frontend/src/lib/payrollRates.js` for its live preview — if you change a rate
 * here, change it there too (tests/Unit/PayrollRateParityTest.php guards this).
 *
 * All multipliers are PREMIUM-INCLUSIVE totals, i.e. 2.00 means "200% of the
 * base rate", not "base + 200%".
 */
class PayrollCalculator
{
    /** Standard working hours in one day, used to derive the hourly rate. */
    public const HOURS_PER_DAY = 8;

    // --- Holiday / rest day premiums (Philippine Labor Code) ---
    public const RATE_SUNDAY_REST_DAY = 1.30;
    public const RATE_SPECIAL_DAY = 1.30;
    public const RATE_SPECIAL_DAY_REST_DAY = 1.50;
    public const RATE_REGULAR_HOLIDAY = 2.00;
    public const RATE_REGULAR_HOLIDAY_REST_DAY = 2.60;

    // --- Night differential premiums ---
    public const RATE_ND_ORDINARY = 1.10;
    public const RATE_ND_REST_SPECIAL = 1.43;
    public const RATE_ND_REGULAR_HOLIDAY = 2.20;

    // --- Overtime premiums (hours only) ---
    public const RATE_OT_REGULAR = 1.25;
    public const RATE_OT_REST_DAY = 1.69;
    public const RATE_OT_SPECIAL_DAY = 1.69;
    public const RATE_OT_SPECIAL_REST_DAY = 1.95;
    public const RATE_OT_REGULAR_HOLIDAY = 2.60;

    /**
     * Fallback employer-share multipliers, applied to the employee share.
     *
     * These are only used when nothing is configured. The real values are
     * editable on the Deduction Settings page (deduction_settings table) so
     * they can be corrected without a deployment.
     *
     * NOTE: a multiple of the employee share is an approximation. Real SSS /
     * PhilHealth / Pag-IBIG employer shares come from published contribution
     * tables. They feed the Contributions Remittance report, so verify them
     * against the current circulars before filing anything from it.
     */
    public const EMPLOYER_SHARE_SSS = 2.0;
    public const EMPLOYER_SHARE_PHILHEALTH = 1.0;
    public const EMPLOYER_SHARE_PAGIBIG = 1.0;

    /**
     * Default mapping of employee-share column to employer-share column and
     * multiplier, used when no configuration is supplied.
     *
     * @var array<string, array{column: string, multiplier: float}>
     */
    public const DEFAULT_EMPLOYER_SHARE_RULES = [
        'sss_deduction' => ['column' => 'sss_employer_share', 'multiplier' => self::EMPLOYER_SHARE_SSS],
        'philhealth_deduction' => ['column' => 'philhealth_employer_share', 'multiplier' => self::EMPLOYER_SHARE_PHILHEALTH],
        'pagibig_deduction' => ['column' => 'pagibig_employer_share', 'multiplier' => self::EMPLOYER_SHARE_PAGIBIG],
    ];

    /**
     * Day/hour premium pairs: [input_days_key, input_hours_key, multiplier].
     */
    private const HOLIDAY_COMPONENTS = [
        ['sunday_rest_day_days', 'sunday_rest_day_hours', self::RATE_SUNDAY_REST_DAY],
        ['special_day_days', 'special_day_hours', self::RATE_SPECIAL_DAY],
        ['special_day_rest_day_days', 'special_day_rest_day_hours', self::RATE_SPECIAL_DAY_REST_DAY],
        ['regular_holiday_days', 'regular_holiday_hours', self::RATE_REGULAR_HOLIDAY],
        ['regular_holiday_rest_day_days', 'regular_holiday_rest_day_hours', self::RATE_REGULAR_HOLIDAY_REST_DAY],
    ];

    private const NIGHT_DIFF_COMPONENTS = [
        ['nd_ordinary_days', 'nd_ordinary_hours', self::RATE_ND_ORDINARY],
        ['nd_rest_special_days', 'nd_rest_special_hours', self::RATE_ND_REST_SPECIAL],
        ['nd_regular_holiday_days', 'nd_regular_holiday_hours', self::RATE_ND_REGULAR_HOLIDAY],
    ];

    /** Overtime pairs: [input_hours_key, multiplier]. */
    private const OVERTIME_COMPONENTS = [
        ['ot_regular_hours', self::RATE_OT_REGULAR],
        ['ot_rest_day_hours', self::RATE_OT_REST_DAY],
        ['ot_special_day_hours', self::RATE_OT_SPECIAL_DAY],
        ['ot_special_rest_day_hours', self::RATE_OT_SPECIAL_REST_DAY],
        ['ot_regular_holiday_hours', self::RATE_OT_REGULAR_HOLIDAY],
    ];

    /** Employee-paid deduction columns, all summed into total_deductions. */
    public const DEDUCTION_FIELDS = [
        'sss_deduction',
        'philhealth_deduction',
        'pagibig_deduction',
        'proc_fee_deduction',
        'gbond_deduction',
        'uniform_deduction',
        'sss_loan_deduction',
        'pagibig_loan_deduction',
        'sss_calamity_loan_deduction',
        'pagibig_calamity_loan_deduction',
        'others_deduction',
    ];

    /** Attendance / premium inputs echoed back onto the stored record. */
    public const ATTENDANCE_FIELDS = [
        'total_days_worked',
        'total_hours_worked',
        'total_late_minutes',
        'sunday_rest_day_days',
        'sunday_rest_day_hours',
        'special_day_days',
        'special_day_hours',
        'special_day_rest_day_days',
        'special_day_rest_day_hours',
        'regular_holiday_days',
        'regular_holiday_hours',
        'regular_holiday_rest_day_days',
        'regular_holiday_rest_day_hours',
        'nd_ordinary_days',
        'nd_ordinary_hours',
        'nd_rest_special_days',
        'nd_rest_special_hours',
        'nd_regular_holiday_days',
        'nd_regular_holiday_hours',
        'ot_regular_hours',
        'ot_rest_day_hours',
        'ot_special_day_hours',
        'ot_special_rest_day_hours',
        'ot_regular_holiday_hours',
    ];

    /**
     * Derive an hourly rate from a daily rate.
     */
    public static function hourlyRateFromDaily(float $dailyRate): float
    {
        return round($dailyRate / self::HOURS_PER_DAY, 2);
    }

    /**
     * Compute every derived payroll column for one pay period.
     *
     * @param  float  $dailyRate   Employee daily rate.
     * @param  float  $hourlyRate  Employee hourly rate.
     * @param  array<string, mixed>  $input  Raw attendance / deduction input.
     * @param  array<string, array{column: string, multiplier: float}>|null  $employerShareRules
     *         Employer-share configuration; defaults to DEFAULT_EMPLOYER_SHARE_RULES.
     * @return array<string, mixed>  Normalized inputs plus all computed totals.
     */
    public function compute(
        float $dailyRate,
        float $hourlyRate,
        array $input,
        ?array $employerShareRules = null,
    ): array {
        $num = static fn (string $key): float => (float) ($input[$key] ?? 0);

        // 1. Basic pay from plain attendance.
        $daysWorked = $num('total_days_worked');
        $hoursWorked = $num('total_hours_worked');
        $basicSalary = ($dailyRate * $daysWorked) + ($hourlyRate * $hoursWorked);

        // 2. Tardiness, charged against the hourly rate per minute.
        $lateMinutes = $num('total_late_minutes');
        $lateDeduction = ($hourlyRate / 60) * $lateMinutes;

        // Premium helper: days are paid at the daily rate, hours at the hourly rate.
        $premium = static function (string $daysKey, string $hoursKey, float $multiplier) use ($num, $dailyRate, $hourlyRate): float {
            return ($num($daysKey) * $dailyRate * $multiplier)
                + ($num($hoursKey) * $hourlyRate * $multiplier);
        };

        // 3. Holiday and rest day premiums.
        $holidayPay = 0.0;
        foreach (self::HOLIDAY_COMPONENTS as [$daysKey, $hoursKey, $multiplier]) {
            $holidayPay += $premium($daysKey, $hoursKey, $multiplier);
        }

        // 4. Night differential.
        $nightDiffPay = 0.0;
        foreach (self::NIGHT_DIFF_COMPONENTS as [$daysKey, $hoursKey, $multiplier]) {
            $nightDiffPay += $premium($daysKey, $hoursKey, $multiplier);
        }

        // 5. Overtime, always hour-based.
        $overtimePay = 0.0;
        foreach (self::OVERTIME_COMPONENTS as [$hoursKey, $multiplier]) {
            $overtimePay += $num($hoursKey) * $hourlyRate * $multiplier;
        }

        // 6. Flat earnings.
        $allowance = $num('allowance_amount');
        $ecola = $num('ecola');
        $adjustment1 = $num('adjustment_1');
        $adjustment2 = $num('adjustment_2');

        $grossPay = $basicSalary
            + $holidayPay
            + $nightDiffPay
            + $overtimePay
            + $allowance
            + $ecola
            + $adjustment1
            + $adjustment2;

        // 7. Deductions.
        $deductions = [];
        foreach (self::DEDUCTION_FIELDS as $field) {
            $deductions[$field] = round($num($field), 2);
        }

        $totalDeductions = $lateDeduction + array_sum($deductions);
        $netPay = $grossPay - $totalDeductions;

        // Employer shares are an employer cost and are never subtracted from
        // the employee, so they are computed after the net pay.
        $employerShares = [];
        foreach ($employerShareRules ?? self::DEFAULT_EMPLOYER_SHARE_RULES as $employeeColumn => $rule) {
            $employerShares[$rule['column']] = round(
                ($deductions[$employeeColumn] ?? 0) * $rule['multiplier'],
                2,
            );
        }

        // Normalized attendance inputs, so stored values always match what was computed.
        $normalized = [];
        foreach (self::ATTENDANCE_FIELDS as $field) {
            $normalized[$field] = $num($field);
        }

        return array_merge($normalized, $deductions, $employerShares, [
            'daily_rate' => $dailyRate,
            'hourly_rate' => $hourlyRate,

            // Earnings
            'ecola' => round($ecola, 2),
            'adjustment_1' => round($adjustment1, 2),
            'adjustment_2' => round($adjustment2, 2),
            'basic_salary' => round($basicSalary, 2),
            'holiday_pay' => round($holidayPay, 2),
            'night_diff_pay' => round($nightDiffPay, 2),
            'overtime_pay' => round($overtimePay, 2),
            'allowance_amount' => round($allowance, 2),
            'gross_pay' => round($grossPay, 2),

            // Totals
            'late_deduction' => round($lateDeduction, 2),
            'total_deductions' => round($totalDeductions, 2),
            'net_pay' => round($netPay, 2),
        ]);
    }

    /**
     * Rates exposed for parity checking against the frontend preview.
     *
     * @return array<string, float>
     */
    public static function rateTable(): array
    {
        return [
            'HOURS_PER_DAY' => self::HOURS_PER_DAY,
            'SUNDAY_REST_DAY' => self::RATE_SUNDAY_REST_DAY,
            'SPECIAL_DAY' => self::RATE_SPECIAL_DAY,
            'SPECIAL_DAY_REST_DAY' => self::RATE_SPECIAL_DAY_REST_DAY,
            'REGULAR_HOLIDAY' => self::RATE_REGULAR_HOLIDAY,
            'REGULAR_HOLIDAY_REST_DAY' => self::RATE_REGULAR_HOLIDAY_REST_DAY,
            'ND_ORDINARY' => self::RATE_ND_ORDINARY,
            'ND_REST_SPECIAL' => self::RATE_ND_REST_SPECIAL,
            'ND_REGULAR_HOLIDAY' => self::RATE_ND_REGULAR_HOLIDAY,
            'OT_REGULAR' => self::RATE_OT_REGULAR,
            'OT_REST_DAY' => self::RATE_OT_REST_DAY,
            'OT_SPECIAL_DAY' => self::RATE_OT_SPECIAL_DAY,
            'OT_SPECIAL_REST_DAY' => self::RATE_OT_SPECIAL_REST_DAY,
            'OT_REGULAR_HOLIDAY' => self::RATE_OT_REGULAR_HOLIDAY,
            'EMPLOYER_SHARE_SSS' => self::EMPLOYER_SHARE_SSS,
            'EMPLOYER_SHARE_PHILHEALTH' => self::EMPLOYER_SHARE_PHILHEALTH,
            'EMPLOYER_SHARE_PAGIBIG' => self::EMPLOYER_SHARE_PAGIBIG,
        ];
    }
}
