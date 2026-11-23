<?php

namespace App\Http\Controllers;

use App\Models\OfficePayroll;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Closing and reopening a pay period.
 *
 * Replaces the pay-run workflow, which was more ceremony than a team this size
 * needs. The part worth keeping was locking: without it, a payslip from six
 * months ago is as editable as today's, and the audit trail only records that
 * figures kept changing.
 *
 * Closing a period marks every payroll record in it final — the API then
 * refuses to edit, re-status or delete them (423). Reopening is possible but
 * admin-only and audited, so an honest mistake is recoverable while a quiet
 * edit to closed books is not.
 */
class PayrollPeriodController extends Controller
{
    /**
     * Every distinct pay period, with its totals and whether it is closed.
     */
    public function index(): JsonResponse
    {
        $periods = OfficePayroll::query()
            ->select('pay_period_start', 'pay_period_end')
            ->selectRaw('COUNT(*) as employee_count')
            ->selectRaw('SUM(gross_pay) as gross_total')
            ->selectRaw('SUM(total_deductions) as deduction_total')
            ->selectRaw('SUM(net_pay) as net_total')
            ->selectRaw('SUM(CASE WHEN locked_at IS NULL THEN 0 ELSE 1 END) as locked_count')
            ->groupBy('pay_period_start', 'pay_period_end')
            ->orderByDesc('pay_period_end')
            ->get()
            ->map(function ($row) {
                $count = (int) $row->employee_count;
                $locked = (int) $row->locked_count;

                return [
                    // Formatted explicitly: the model's date cast shapes
                    // toArray() on a model, but these are plain values in an
                    // array, so a Carbon would serialise as a full ISO
                    // timestamp rather than the calendar date it represents.
                    'pay_period_start' => $this->asDate($row->pay_period_start),
                    'pay_period_end' => $this->asDate($row->pay_period_end),
                    'employee_count' => $count,
                    'gross_total' => (float) $row->gross_total,
                    'deduction_total' => (float) $row->deduction_total,
                    'net_total' => (float) $row->net_total,
                    'locked_count' => $locked,
                    // Only a period where every record is locked counts as
                    // closed; a partially locked one still needs attention.
                    'is_closed' => $count > 0 && $locked === $count,
                ];
            });

        return response()->json(['success' => true, 'data' => $periods]);
    }

    /**
     * Close a period: lock every payroll record inside it.
     */
    public function close(Request $request): JsonResponse
    {
        $validated = $this->validatePeriod($request);

        $locked = DB::transaction(function () use ($validated): int {
            $records = OfficePayroll::query()
                ->unlocked()
                ->whereDate('pay_period_start', '>=', $validated['from'])
                ->whereDate('pay_period_end', '<=', $validated['to'])
                ->get();

            $lockedAt = now();

            // One save per record rather than a mass update, so the audit trail
            // shows the closure against each individual payslip.
            foreach ($records as $record) {
                $record->update(['locked_at' => $lockedAt]);
            }

            return $records->count();
        });

        if ($locked === 0) {
            return response()->json([
                'success' => false,
                'message' => 'There is nothing to close in that period — it has no payroll, or everything in it is already closed.',
            ], 422);
        }

        return response()->json([
            'success' => true,
            'message' => "Period closed. {$locked} payroll record(s) are now final.",
        ]);
    }

    /**
     * Reopen a closed period.
     *
     * Audited like any other change, so reopening closed books always leaves a
     * trace naming who did it.
     */
    public function reopen(Request $request): JsonResponse
    {
        $validated = $this->validatePeriod($request);

        $unlocked = DB::transaction(function () use ($validated): int {
            $records = OfficePayroll::query()
                ->locked()
                ->whereDate('pay_period_start', '>=', $validated['from'])
                ->whereDate('pay_period_end', '<=', $validated['to'])
                ->get();

            foreach ($records as $record) {
                $record->update(['locked_at' => null]);
            }

            return $records->count();
        });

        if ($unlocked === 0) {
            return response()->json([
                'success' => false,
                'message' => 'There is nothing to reopen in that period.',
            ], 422);
        }

        return response()->json([
            'success' => true,
            'message' => "Period reopened. {$unlocked} payroll record(s) can be edited again.",
        ]);
    }

    /**
     * A plain Y-m-d string, whatever the driver handed back.
     */
    private function asDate(mixed $value): ?string
    {
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d');
        }

        return $value === null ? null : substr((string) $value, 0, 10);
    }

    /**
     * @return array{from: string, to: string}
     */
    private function validatePeriod(Request $request): array
    {
        return $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after_or_equal:from'],
        ]);
    }
}
