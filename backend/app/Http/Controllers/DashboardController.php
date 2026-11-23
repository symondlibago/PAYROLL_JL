<?php

namespace App\Http\Controllers;

use App\Models\Employee;
use App\Models\OfficePayroll;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The dashboard's figures, computed in the database.
 *
 * This screen used to be built by downloading every payroll record that had
 * ever been processed, plus every office employee, and adding the columns up
 * in the browser. It worked, but the cost grew with every fortnight the system
 * ran: a couple of years in, opening the landing page meant transferring and
 * parsing megabytes of JSON to render about twenty numbers, and all of that
 * work landed on whichever machine the person was sitting at.
 *
 * Now it is five aggregate queries and a few kilobytes of response.
 *
 * Each half is permitted separately, because payroll and employees are
 * separate abilities — somebody allowed one and not the other gets the part
 * they are entitled to and nothing for the rest.
 */
class DashboardController extends Controller
{
    /** How many recent records the activity list shows. */
    private const RECENT_LIMIT = 6;

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $payroll = $user->hasPermission('payroll.view') ? $this->payroll() : null;
        $workforce = $user->hasPermission('employees.view') ? $this->workforce() : null;

        return response()->json([
            'success' => true,
            'data' => [
                'payroll' => $payroll,
                'workforce' => $workforce,
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payroll(): array
    {
        // One row: the counts and the latest period boundary. Doing this first
        // means the per-period query below can be narrowed to a single date
        // instead of scanning everything twice.
        $overall = OfficePayroll::query()
            ->selectRaw(implode(', ', [
                'COUNT(*) as total',
                'MAX(pay_period_end) as latest_end',
                'SUM(CASE WHEN net_pay < 0 THEN 1 ELSE 0 END) as negative_net',
            ]))
            ->first();

        $latestEnd = $overall->latest_end;

        $statusCounts = OfficePayroll::query()
            ->groupBy('status')
            ->selectRaw('status, COUNT(*) as total')
            ->pluck('total', 'status')
            ->map(fn ($total): int => (int) $total)
            ->all();

        // Zero-fill, so the frontend can render every status without having to
        // know which ones happened to appear in the data.
        $counts = [];
        foreach (OfficePayroll::STATUSES as $status) {
            $counts[$status] = $statusCounts[$status] ?? 0;
        }

        $period = null;

        if ($latestEnd !== null) {
            $totals = OfficePayroll::query()
                // A direct comparison, not whereDate(): the column is a DATE
                // already, and DATE(pay_period_end) = ? would stop the index
                // on it being used.
                ->where('pay_period_end', $latestEnd)
                ->selectRaw(implode(', ', [
                    'COUNT(*) as records',
                    'MIN(pay_period_start) as period_start',
                    'SUM(gross_pay) as gross',
                    'SUM(total_deductions) as deductions',
                    'SUM(net_pay) as net',
                ]))
                ->first();

            $period = [
                'start' => $this->asDate($totals->period_start),
                'end' => $this->asDate($latestEnd),
                'records' => (int) $totals->records,
                'gross' => round((float) $totals->gross, 2),
                'deductions' => round((float) $totals->deductions, 2),
                'net' => round((float) $totals->net, 2),
            ];
        }

        return [
            'total_records' => (int) $overall->total,
            'status_counts' => $counts,
            'negative_net' => (int) $overall->negative_net,
            'latest_period' => $period,
            'recent' => $this->recent(),
        ];
    }

    /**
     * The newest few records, with only the columns the activity list shows.
     *
     * @return array<int, array<string, mixed>>
     */
    private function recent(): array
    {
        return OfficePayroll::query()
            ->orderByDesc('created_at')
            ->limit(self::RECENT_LIMIT)
            ->get(['id', 'employee_name', 'position', 'pay_period_end', 'status', 'net_pay'])
            ->map(fn (OfficePayroll $payroll): array => [
                'id' => $payroll->id,
                'employee_name' => $payroll->employee_name,
                'position' => $payroll->position,
                'pay_period_end' => $payroll->pay_period_end?->toDateString(),
                'status' => $payroll->status,
                'net_pay' => round((float) $payroll->net_pay, 2),
            ])
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function workforce(): array
    {
        // Counted in SQL rather than by fetching the rows and filtering them:
        // the dashboard only ever shows how many there are.
        $counts = Employee::query()
            ->where('status', 'Office')
            ->selectRaw(implode(', ', [
                'COUNT(*) as total',
                "SUM(CASE WHEN sss IS NULL OR sss = '' "
                    ."OR tin IS NULL OR tin = '' "
                    ."OR ((bank_account_number IS NULL OR bank_account_number = '') "
                    ."AND (bank_type IS NULL OR bank_type = '')) "
                    .'THEN 1 ELSE 0 END) as incomplete',
            ]))
            ->first();

        return [
            'office_employees' => (int) $counts->total,
            'missing_details' => (int) $counts->incomplete,
        ];
    }

    /**
     * MySQL hands back a DATE as a string and SQLite as a full timestamp, so
     * trim whatever arrives to the date part the frontend expects.
     */
    private function asDate(mixed $value): ?string
    {
        if (blank($value)) {
            return null;
        }

        return substr((string) $value, 0, 10);
    }
}
