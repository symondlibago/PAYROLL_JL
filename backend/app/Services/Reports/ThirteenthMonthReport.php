<?php

namespace App\Services\Reports;

use App\Models\OfficePayroll;
use Illuminate\Support\Collection;

/**
 * 13th month pay for a calendar year.
 *
 * ---------------------------------------------------------------------------
 * The rule (Presidential Decree 851)
 * ---------------------------------------------------------------------------
 * Every rank-and-file employee who worked at least one month in the calendar
 * year is entitled to:
 *
 *     total basic salary earned during the year ÷ 12
 *
 * Three things about that formula are worth stating, because they are what
 * people most often get wrong:
 *
 *  - It is ALWAYS divided by 12, never by the number of months actually
 *    worked. Somebody who started in July has half a year of basic salary in
 *    the numerator, so dividing by 12 already gives them half a share. Dividing
 *    by 6 instead would pay them a full share they have not earned.
 *
 *  - "Basic salary" excludes overtime, holiday premium, night differential,
 *    allowances, ECOLA and any other benefit not integrated into the basic
 *    wage. This system stores basic pay in its own column, separate from each
 *    of those, so the exclusion is structural rather than something this report
 *    has to pick apart.
 *
 *  - Unworked days are already excluded, because basic pay here is earned per
 *    day actually worked. Tardiness is the one open question: it is docked on a
 *    separate line rather than reduced from basic pay, so whether it comes out
 *    of the basis is a policy choice. Taking it out is the stricter and more
 *    defensible reading — you are paid for service rendered — and is the
 *    default, but it is a setting because practice varies between employers.
 *
 * It must be paid on or before 24 December.
 *
 * ---------------------------------------------------------------------------
 * What this deliberately does not do
 * ---------------------------------------------------------------------------
 * It computes, it does not pay. There is no record here of a 13th month having
 * been released — this answers "what do we owe each person", which is the thing
 * you need before anybody can be paid.
 *
 * It also does not withhold tax. 13th month pay and other benefits are exempt
 * up to ₱90,000 for the year (NIRC §32(B)(7)(e), as amended by TRAIN); anything
 * above that is taxable. This system does not compute withholding tax at all,
 * so rather than guess, the report flags whoever crosses the threshold and
 * leaves the computation to whoever files the return.
 */
class ThirteenthMonthReport
{
    /** Months in the divisor. Fixed by law — not the number of months worked. */
    public const MONTHS_IN_YEAR = 12;

    /**
     * 13th month pay and other benefits above this are taxable for the year.
     *
     * TRAIN Law (RA 10963). A ceiling, not a rate: the first ₱90,000 is exempt
     * and only the excess is taxed.
     */
    public const TAX_EXEMPT_CEILING = 90000.00;

    /**
     * @param  array{year: int, client?: ?string, department?: ?string, deduct_tardiness?: bool}  $filters
     * @return array<string, mixed>
     */
    public function run(array $filters): array
    {
        $year = (int) $filters['year'];
        $deductTardiness = $filters['deduct_tardiness'] ?? true;

        $rows = $this->aggregate($year, $filters)
            ->map(fn (object $row): array => $this->present($row, $deductTardiness))
            // Somebody with no basic pay at all in the year has nothing to
            // compute from — an allowance-only or fully-reversed record.
            ->filter(fn (array $row): bool => $row['basic_earned'] > 0)
            ->sortBy('employee_name', SORT_NATURAL | SORT_FLAG_CASE)
            ->values();

        return [
            'rows' => $rows->all(),
            'totals' => $this->totals($rows),
            'meta' => [
                'year' => $year,
                'deduct_tardiness' => $deductTardiness,
                'divisor' => self::MONTHS_IN_YEAR,
                'tax_exempt_ceiling' => self::TAX_EXEMPT_CEILING,
                'pay_on_or_before' => sprintf('%d-12-24', $year),
                'basis' => $deductTardiness
                    ? 'Basic pay earned, less tardiness deductions.'
                    : 'Basic pay earned, before tardiness deductions.',
            ],
        ];
    }

    /**
     * One row per employee, summed across every pay period of the year.
     *
     * @param  array<string, mixed>  $filters
     * @return Collection<int, object>
     */
    private function aggregate(int $year, array $filters): Collection
    {
        return OfficePayroll::query()
            // A left join: an employee archived during the year still earned
            // their 13th month, and must not drop out of the list.
            ->leftJoin('employees', 'employees.id', '=', 'office_payrolls.employee_id')
            // A range rather than whereYear(), which compiles to
            // YEAR(pay_period_end) = ? — wrapping the column in a function
            // stops MySQL using the index on it and scans the whole table.
            ->whereBetween('office_payrolls.pay_period_end', [
                sprintf('%d-01-01', $year),
                sprintf('%d-12-31', $year),
            ])
            ->when(
                filled($filters['client'] ?? null),
                fn ($query) => $query->where('employees.client_name', $filters['client']),
            )
            ->when(
                filled($filters['department'] ?? null),
                fn ($query) => $query->where('employees.department_location', $filters['department']),
            )
            ->groupBy('office_payrolls.employee_id')
            ->selectRaw(implode(', ', [
                'office_payrolls.employee_id as employee_id',
                // MAX() rather than grouping by these as well: it keeps the
                // GROUP BY to one column and so behaves the same under MySQL's
                // ONLY_FULL_GROUP_BY as it does on SQLite in the tests.
                'MAX(office_payrolls.employee_name) as employee_name',
                'MAX(office_payrolls.employee_code) as employee_code',
                'MAX(office_payrolls.position) as position',
                'MAX(employees.client_name) as client_name',
                'MAX(employees.department_location) as department_location',
                'MAX(employees.date_started) as date_started',
                'COUNT(*) as periods',
                // SUBSTR over the date, not DATE_FORMAT or strftime: those are
                // vendor-specific, and this is the same on both engines.
                "COUNT(DISTINCT SUBSTR(office_payrolls.pay_period_end, 1, 7)) as months_covered",
                'SUM(office_payrolls.basic_salary) as basic_earned',
                'SUM(office_payrolls.late_deduction) as tardiness',
                'MIN(office_payrolls.pay_period_start) as first_period',
                'MAX(office_payrolls.pay_period_end) as last_period',
            ]))
            ->get();
    }

    /**
     * @return array<string, mixed>
     */
    private function present(object $row, bool $deductTardiness): array
    {
        $basicEarned = round((float) $row->basic_earned, 2);
        $tardiness = round((float) $row->tardiness, 2);
        $basis = round($deductTardiness ? $basicEarned - $tardiness : $basicEarned, 2);

        // Never pay a negative 13th month: tardiness exceeding basic pay means
        // something is wrong with the records, not that the employee owes money.
        $basis = max($basis, 0.0);
        $amount = round($basis / self::MONTHS_IN_YEAR, 2);

        return [
            'employee_id' => $row->employee_id,
            'employee_name' => $row->employee_name,
            'employee_code' => $row->employee_code,
            'position' => $row->position,
            'client_name' => $row->client_name,
            'department_location' => $row->department_location,
            'date_started' => $row->date_started,

            'periods' => (int) $row->periods,
            'months_covered' => (int) $row->months_covered,
            'first_period' => $row->first_period,
            'last_period' => $row->last_period,

            'basic_earned' => $basicEarned,
            'tardiness' => $tardiness,
            'basis' => $basis,
            'thirteenth_month' => $amount,

            // Below a full year of coverage the figure is a part share. Shown
            // so nobody reads a small amount as a mistake.
            'is_partial_year' => (int) $row->months_covered < self::MONTHS_IN_YEAR,
            'is_taxable' => $amount > self::TAX_EXEMPT_CEILING,
            'taxable_excess' => $amount > self::TAX_EXEMPT_CEILING
                ? round($amount - self::TAX_EXEMPT_CEILING, 2)
                : 0.0,
        ];
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    private function totals(Collection $rows): array
    {
        return [
            'employees' => $rows->count(),
            'basic_earned' => round($rows->sum('basic_earned'), 2),
            'tardiness' => round($rows->sum('tardiness'), 2),
            'basis' => round($rows->sum('basis'), 2),
            'thirteenth_month' => round($rows->sum('thirteenth_month'), 2),
            'partial_year' => $rows->where('is_partial_year', true)->count(),
            'taxable' => $rows->where('is_taxable', true)->count(),
        ];
    }
}
