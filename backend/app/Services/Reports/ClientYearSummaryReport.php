<?php

namespace App\Services\Reports;

use App\Models\OfficePayroll;
use Illuminate\Support\Collection;

/**
 * A year of payroll summarised per client.
 *
 * This is a manpower provider: employees are deployed to client companies, and
 * the question at the end of a year is what each of those clients cost. So the
 * grouping is by client, and the headline figure is not net pay but **total
 * cost to the company** — gross pay plus the employer's own share of SSS,
 * PhilHealth and Pag-IBIG.
 *
 * That distinction matters and is easy to get wrong. Net pay is what the
 * employee receives. Gross is what they earned. Neither is what the deployment
 * actually costs, because the employer contributions are paid on top of gross
 * and never come out of the employee's pay. Billing a client from the net
 * figure would undercharge by the deductions *and* the employer share.
 *
 * Each client also gets a month-by-month series, which is where seasonal
 * patterns and one-off spikes show up — a client whose December doubles is
 * worth knowing about before renewing a contract.
 */
class ClientYearSummaryReport
{
    /** Shown for payroll whose employee record has no client set. */
    public const UNASSIGNED = 'Unassigned';

    /**
     * Earnings columns, summed per client.
     *
     * @var array<int, string>
     */
    private const EARNINGS = [
        'basic_salary',
        'holiday_pay',
        'night_diff_pay',
        'overtime_pay',
        'allowance_amount',
        'ecola',
        'adjustment_1',
        'adjustment_2',
    ];

    /**
     * What the employer pays on top of gross. Never deducted from the employee.
     *
     * @var array<int, string>
     */
    private const EMPLOYER_SHARES = [
        'sss_employer_share',
        'philhealth_employer_share',
        'pagibig_employer_share',
    ];

    /**
     * @param  array{year: int, client?: ?string}  $filters
     * @return array<string, mixed>
     */
    public function run(array $filters): array
    {
        $year = (int) $filters['year'];

        $clients = $this->bucket($this->aggregate($year, $filters))
            ->map(fn (array $bucket): array => $this->present($bucket))
            ->sortByDesc('total_cost')
            ->values();

        $monthly = $this->monthly($year, $filters);

        // Attached per client rather than returned as a separate series, so the
        // frontend does not have to join them back up.
        $clients = $clients->map(function (array $client) use ($monthly): array {
            $client['months'] = $monthly[$client['client_name']] ?? [];

            return $client;
        });

        return [
            'rows' => $clients->all(),
            'totals' => $this->totals($clients),
            'meta' => [
                'year' => $year,
                'earnings_columns' => self::EARNINGS,
                'employer_share_columns' => self::EMPLOYER_SHARES,
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Collection<int, object>
     */
    private function aggregate(int $year, array $filters): Collection
    {
        $sums = [];

        foreach ([...self::EARNINGS, ...self::EMPLOYER_SHARES] as $column) {
            $sums[] = "SUM(office_payrolls.{$column}) as {$column}";
        }

        return OfficePayroll::query()
            ->leftJoin('employees', 'employees.id', '=', 'office_payrolls.employee_id')
            ->whereBetween('office_payrolls.pay_period_end', $this->yearRange($year))
            ->when(
                filled($filters['client'] ?? null),
                fn ($query) => $query->where('employees.client_name', $filters['client']),
            )
            ->groupBy('employees.client_name')
            ->selectRaw(implode(', ', [
                'employees.client_name as client_name',
                'COUNT(*) as records',
                'COUNT(DISTINCT office_payrolls.employee_id) as headcount',
                'SUM(office_payrolls.gross_pay) as gross_pay',
                'SUM(office_payrolls.late_deduction) as late_deduction',
                'SUM(office_payrolls.total_deductions) as total_deductions',
                'SUM(office_payrolls.net_pay) as net_pay',
                ...$sums,
            ]))
            ->get();
    }

    /**
     * Month-by-month totals, grouped by client then month number.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, array<int, array<string, mixed>>>
     */
    private function monthly(int $year, array $filters): array
    {
        $rows = OfficePayroll::query()
            ->leftJoin('employees', 'employees.id', '=', 'office_payrolls.employee_id')
            ->whereBetween('office_payrolls.pay_period_end', $this->yearRange($year))
            ->when(
                filled($filters['client'] ?? null),
                fn ($query) => $query->where('employees.client_name', $filters['client']),
            )
            // SUBSTR, not DATE_FORMAT or strftime: those are vendor-specific,
            // and this reads the same on MySQL and on SQLite in the tests.
            ->groupBy('employees.client_name')
            ->groupByRaw('SUBSTR(office_payrolls.pay_period_end, 1, 7)')
            ->selectRaw(implode(', ', [
                'employees.client_name as client_name',
                'SUBSTR(office_payrolls.pay_period_end, 1, 7) as month',
                'COUNT(DISTINCT office_payrolls.employee_id) as headcount',
                'SUM(office_payrolls.gross_pay) as gross_pay',
                'SUM(office_payrolls.net_pay) as net_pay',
                'SUM(office_payrolls.sss_employer_share + office_payrolls.philhealth_employer_share '
                    .'+ office_payrolls.pagibig_employer_share) as employer_share',
            ]))
            ->get();

        // Keyed by client then month, so the NULL and '' client rows merge the
        // same way they do in the summary above.
        $byClientMonth = [];

        foreach ($rows as $row) {
            $client = $this->clientLabel($row->client_name);
            $month = $row->month;

            $existing = $byClientMonth[$client][$month] ?? [
                'month' => $month,
                'headcount' => 0,
                'gross_pay' => 0.0,
                'net_pay' => 0.0,
                'employer_share' => 0.0,
            ];

            $existing['headcount'] += (int) $row->headcount;
            $existing['gross_pay'] += (float) $row->gross_pay;
            $existing['net_pay'] += (float) $row->net_pay;
            $existing['employer_share'] += (float) $row->employer_share;

            $byClientMonth[$client][$month] = $existing;
        }

        $byClient = [];

        foreach ($byClientMonth as $client => $months) {
            ksort($months);

            $byClient[$client] = array_values(array_map(static function (array $month): array {
                $gross = round($month['gross_pay'], 2);
                $employerShare = round($month['employer_share'], 2);

                return [
                    'month' => $month['month'],
                    'headcount' => $month['headcount'],
                    'gross_pay' => $gross,
                    'net_pay' => round($month['net_pay'], 2),
                    'employer_share' => $employerShare,
                    'total_cost' => round($gross + $employerShare, 2),
                ];
            }, $months));
        }

        return $byClient;
    }

    /**
     * Fold the database rows into one bucket per client name.
     *
     * The grouping is on the raw column rather than on a COALESCE expression,
     * because MySQL's ONLY_FULL_GROUP_BY rejects selecting such an expression
     * over a left-joined column even when the GROUP BY repeats it verbatim.
     * That leaves NULL and '' as separate rows, which are merged here — the two
     * mean the same thing and both belong under "Unassigned".
     *
     * Client counts are small, so this costs nothing; the per-record work still
     * happens in the database.
     *
     * @param  Collection<int, object>  $rows
     * @return Collection<string, array<string, mixed>>
     */
    private function bucket(Collection $rows): Collection
    {
        $buckets = [];

        $numeric = [
            'records', 'headcount', 'gross_pay', 'late_deduction',
            'total_deductions', 'net_pay',
            ...self::EARNINGS, ...self::EMPLOYER_SHARES,
        ];

        foreach ($rows as $row) {
            $name = $this->clientLabel($row->client_name);

            if (! isset($buckets[$name])) {
                $buckets[$name] = array_fill_keys($numeric, 0.0);
                $buckets[$name]['client_name'] = $name;
            }

            foreach ($numeric as $column) {
                // Headcount is a COUNT(DISTINCT) per row, and the only rows
                // ever merged are the NULL and '' buckets, whose employees are
                // by definition different people. Adding them is correct.
                $buckets[$name][$column] += (float) ($row->{$column} ?? 0);
            }
        }

        return collect($buckets);
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function present(array $row): array
    {
        $earnings = [];
        foreach (self::EARNINGS as $column) {
            $earnings[$column] = round((float) ($row[$column] ?? 0), 2);
        }

        $employerShares = [];
        foreach (self::EMPLOYER_SHARES as $column) {
            $employerShares[$column] = round((float) ($row[$column] ?? 0), 2);
        }

        $gross = round((float) $row['gross_pay'], 2);
        $employerShareTotal = round(array_sum($employerShares), 2);

        return [
            'client_name' => $row['client_name'],
            'headcount' => (int) $row['headcount'],
            'records' => (int) $row['records'],

            'earnings' => $earnings,
            'gross_pay' => $gross,

            'late_deduction' => round((float) $row['late_deduction'], 2),
            'total_deductions' => round((float) $row['total_deductions'], 2),
            'net_pay' => round((float) $row['net_pay'], 2),

            'employer_shares' => $employerShares,
            'employer_share_total' => $employerShareTotal,

            // What the deployment actually cost: the employer contributions sit
            // on top of gross, they are not taken out of it.
            'total_cost' => round($gross + $employerShareTotal, 2),

            // Useful for comparing clients of different sizes.
            'average_cost_per_head' => (int) $row['headcount'] > 0
                ? round(($gross + $employerShareTotal) / (int) $row['headcount'], 2)
                : 0.0,
        ];
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $clients
     * @return array<string, mixed>
     */
    private function totals(Collection $clients): array
    {
        return [
            'clients' => $clients->count(),
            // Summed per client, so somebody deployed to two clients during the
            // year counts once for each. That is the right reading of "how many
            // people did this client have", and the wrong one for "how many
            // people do we employ" — which is not what this report answers.
            'headcount' => $clients->sum('headcount'),
            'records' => $clients->sum('records'),
            'gross_pay' => round($clients->sum('gross_pay'), 2),
            'total_deductions' => round($clients->sum('total_deductions'), 2),
            'net_pay' => round($clients->sum('net_pay'), 2),
            'employer_share_total' => round($clients->sum('employer_share_total'), 2),
            'total_cost' => round($clients->sum('total_cost'), 2),
        ];
    }

    /**
     * The first and last day of a year, as a range to compare against.
     *
     * Used instead of whereYear(), which compiles to YEAR(pay_period_end) = ?
     * — and wrapping the column in a function stops MySQL using the index on
     * it, turning every report into a full table scan.
     *
     * @return array{0: string, 1: string}
     */
    private function yearRange(int $year): array
    {
        return [sprintf('%d-01-01', $year), sprintf('%d-12-31', $year)];
    }

    /**
     * Payroll whose employee has no client falls into one named bucket, rather
     * than appearing as a blank row or being dropped.
     */
    private function clientLabel(?string $name): string
    {
        return filled($name) ? $name : self::UNASSIGNED;
    }
}
