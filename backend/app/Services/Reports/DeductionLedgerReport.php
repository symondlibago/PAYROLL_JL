<?php

namespace App\Services\Reports;

use App\Models\DeductionSetting;
use App\Models\OfficePayroll;
use App\Services\PayrollCalculator;
use Illuminate\Support\Collection;

/**
 * Everything deducted from each employee over a date range.
 *
 * Answers the question payroll actually gets asked: "how much has Juan paid off
 * his SSS loan so far?", or "what have we collected in G-Bond this year?".
 * Individual payslips hold that information but spread across twenty-four of
 * them, which is no use when somebody is standing at the desk asking.
 *
 * Two levels:
 *
 *  - The summary is one row per employee with a column per deduction type and
 *    a total. That is the export HR asked for.
 *  - The detail is one employee's periods listed out, so a disputed total can
 *    be traced to the exact pay periods it came from.
 *
 * Tardiness is reported alongside but kept separate from the rest. It is a
 * deduction in the sense that it reduces net pay, but it is not money collected
 * toward anything — lumping it into a loans total would overstate what has been
 * paid off.
 */
class DeductionLedgerReport
{
    /**
     * The columns reported, in the order they are shown.
     *
     * Taken from the calculator so this cannot drift from what payroll actually
     * deducts: a deduction added there appears here without this file changing.
     *
     * @return array<int, string>
     */
    public static function columns(): array
    {
        return PayrollCalculator::DEDUCTION_FIELDS;
    }

    /**
     * Readable names for the columns, preferring whatever the Deduction
     * Settings page calls them so one rename changes both.
     *
     * @return array<string, string>
     */
    public static function labels(): array
    {
        // A setting's `key` is the payroll column it fills — see
        // DeductionSetting::defaultsForPayroll(), which uses it as one.
        $configured = DeductionSetting::query()
            ->pluck('label', 'key')
            ->filter()
            ->all();

        $labels = [];

        foreach (self::columns() as $column) {
            $labels[$column] = $configured[$column] ?? self::fallbackLabel($column);
        }

        return $labels;
    }

    /**
     * Turn `sss_calamity_loan_deduction` into "Sss Calamity Loan".
     *
     * Only used for a column with no row on the Deduction Settings page.
     */
    private static function fallbackLabel(string $column): string
    {
        return ucwords(str_replace('_', ' ', preg_replace('/_deduction$/', '', $column)));
    }

    /**
     * @param  array{from: string, to: string, client?: ?string, department?: ?string, employee_id?: ?int}  $filters
     * @return array<string, mixed>
     */
    public function run(array $filters): array
    {
        $rows = $this->aggregate($filters)
            ->map(fn (object $row): array => $this->present($row))
            // An employee with nothing deducted in the range is noise in a
            // report about what has been deducted.
            ->filter(fn (array $row): bool => $row['total'] > 0 || $row['tardiness'] > 0)
            ->sortBy('employee_name', SORT_NATURAL | SORT_FLAG_CASE)
            ->values();

        return [
            'rows' => $rows->all(),
            'totals' => $this->totals($rows),
            'meta' => [
                'from' => $filters['from'],
                'to' => $filters['to'],
                'columns' => self::columns(),
                'labels' => self::labels(),
            ],
        ];
    }

    /**
     * One employee's deductions period by period, for tracing a total back to
     * where it came from.
     *
     * @param  array{from: string, to: string}  $filters
     * @return array<string, mixed>
     */
    public function detail(int $employeeId, array $filters): array
    {
        $periods = OfficePayroll::query()
            ->where('employee_id', $employeeId)
            ->where('pay_period_end', '>=', $filters['from'])
            ->where('pay_period_end', '<=', $filters['to'])
            ->orderBy('pay_period_start')
            ->get([
                'id', 'employee_name', 'pay_period_start', 'pay_period_end', 'status',
                'late_deduction', 'total_deductions', 'net_pay',
                ...self::columns(),
            ]);

        $running = [];
        $rows = [];

        foreach ($periods as $period) {
            $amounts = [];

            foreach (self::columns() as $column) {
                $amount = round((float) $period->{$column}, 2);
                $amounts[$column] = $amount;
                // A running total per type, so the detail answers "how much had
                // been collected by this date" and not only "how much that day".
                $running[$column] = round(($running[$column] ?? 0) + $amount, 2);
            }

            $rows[] = [
                'id' => $period->id,
                'pay_period_start' => $period->pay_period_start?->toDateString(),
                'pay_period_end' => $period->pay_period_end?->toDateString(),
                'status' => $period->status,
                'amounts' => $amounts,
                'running' => $running,
                'tardiness' => round((float) $period->late_deduction, 2),
                'period_total' => round(array_sum($amounts), 2),
                'total_deductions' => round((float) $period->total_deductions, 2),
                'net_pay' => round((float) $period->net_pay, 2),
            ];
        }

        return [
            'employee_id' => $employeeId,
            'employee_name' => $periods->first()?->employee_name,
            'rows' => $rows,
            'running' => $running,
            'meta' => [
                'from' => $filters['from'],
                'to' => $filters['to'],
                'columns' => self::columns(),
                'labels' => self::labels(),
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Collection<int, object>
     */
    private function aggregate(array $filters): Collection
    {
        $sums = array_map(
            static fn (string $column): string => "SUM(office_payrolls.{$column}) as {$column}",
            self::columns(),
        );

        return OfficePayroll::query()
            ->leftJoin('employees', 'employees.id', '=', 'office_payrolls.employee_id')
            ->where('office_payrolls.pay_period_end', '>=', $filters['from'])
            ->where('office_payrolls.pay_period_end', '<=', $filters['to'])
            ->when(
                filled($filters['client'] ?? null),
                fn ($query) => $query->where('employees.client_name', $filters['client']),
            )
            ->when(
                filled($filters['department'] ?? null),
                fn ($query) => $query->where('employees.department_location', $filters['department']),
            )
            ->when(
                filled($filters['employee_id'] ?? null),
                fn ($query) => $query->where('office_payrolls.employee_id', $filters['employee_id']),
            )
            ->groupBy('office_payrolls.employee_id')
            ->selectRaw(implode(', ', [
                'office_payrolls.employee_id as employee_id',
                'MAX(office_payrolls.employee_name) as employee_name',
                'MAX(office_payrolls.employee_code) as employee_code',
                'MAX(office_payrolls.position) as position',
                'MAX(employees.client_name) as client_name',
                'MAX(employees.department_location) as department_location',
                'COUNT(*) as periods',
                'SUM(office_payrolls.late_deduction) as tardiness',
                'SUM(office_payrolls.total_deductions) as total_deductions',
                ...$sums,
            ]))
            ->get();
    }

    /**
     * @return array<string, mixed>
     */
    private function present(object $row): array
    {
        $amounts = [];

        foreach (self::columns() as $column) {
            $amounts[$column] = round((float) ($row->{$column} ?? 0), 2);
        }

        return [
            'employee_id' => $row->employee_id,
            'employee_name' => $row->employee_name,
            'employee_code' => $row->employee_code,
            'position' => $row->position,
            'client_name' => $row->client_name,
            'department_location' => $row->department_location,
            'periods' => (int) $row->periods,
            'amounts' => $amounts,
            // Collected toward something, tardiness excluded.
            'total' => round(array_sum($amounts), 2),
            'tardiness' => round((float) $row->tardiness, 2),
            // Everything that came off their pay, tardiness included. Matches
            // the figure on the payslip.
            'total_deductions' => round((float) $row->total_deductions, 2),
        ];
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    private function totals(Collection $rows): array
    {
        $amounts = [];

        foreach (self::columns() as $column) {
            $amounts[$column] = round(
                $rows->sum(fn (array $row): float => $row['amounts'][$column]),
                2,
            );
        }

        return [
            'employees' => $rows->count(),
            'amounts' => $amounts,
            'total' => round($rows->sum('total'), 2),
            'tardiness' => round($rows->sum('tardiness'), 2),
            'total_deductions' => round($rows->sum('total_deductions'), 2),
        ];
    }
}
