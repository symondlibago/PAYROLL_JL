<?php

namespace App\Http\Controllers;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Services\Reports\ClientYearSummaryReport;
use App\Services\Reports\DeductionLedgerReport;
use App\Services\Reports\ThirteenthMonthReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Reports that read across pay periods rather than within one.
 *
 * Every figure is aggregated in the database and only the summary travels.
 * Computing these in the browser would mean downloading a year of payroll —
 * tens of thousands of rows — to add up columns the database can add up in one
 * query, and would get slower every year the system is in use.
 *
 * All three need `reports.view`.
 */
class ReportController extends Controller
{
    /**
     * The years, clients and departments there is actually payroll for.
     *
     * Lets the report screen offer real choices instead of a free-text year box
     * that can be pointed at a year with no data in it.
     */
    public function options(): JsonResponse
    {
        $years = OfficePayroll::query()
            ->selectRaw('DISTINCT SUBSTR(pay_period_end, 1, 4) as year')
            ->orderByDesc('year')
            ->pluck('year')
            ->map(fn ($year): int => (int) $year)
            ->values();

        return response()->json([
            'success' => true,
            'data' => [
                // Fall back to this year so a system with no payroll yet still
                // opens on something sensible rather than an empty select.
                'years' => $years->isEmpty() ? [(int) date('Y')] : $years->all(),
                'clients' => $this->distinct('client_name'),
                'departments' => $this->distinct('department_location'),
            ],
        ]);
    }

    /**
     * 13th month pay for a calendar year.
     *
     * See ThirteenthMonthReport for the rule this implements and the two
     * choices it deliberately leaves open.
     */
    public function thirteenthMonth(Request $request, ThirteenthMonthReport $report): JsonResponse
    {
        $validated = $request->validate([
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'client' => ['nullable', 'string', 'max:255'],
            'department' => ['nullable', 'string', 'max:255'],
            'deduct_tardiness' => ['nullable', 'boolean'],
        ]);

        return response()->json([
            'success' => true,
            ...$report->run([
                'year' => $validated['year'],
                'client' => $validated['client'] ?? null,
                'department' => $validated['department'] ?? null,
                'deduct_tardiness' => $request->boolean('deduct_tardiness', true),
            ]),
        ]);
    }

    /**
     * Everything deducted from each employee over a date range.
     */
    public function deductions(Request $request, DeductionLedgerReport $report): JsonResponse
    {
        $validated = $this->validateRange($request, [
            'client' => ['nullable', 'string', 'max:255'],
            'department' => ['nullable', 'string', 'max:255'],
            'employee_id' => ['nullable', 'integer', 'exists:employees,id'],
        ]);

        return response()->json([
            'success' => true,
            ...$report->run($validated),
        ]);
    }

    /**
     * One employee's deductions period by period, for tracing a total.
     */
    public function employeeDeductions(
        Request $request,
        Employee $employee,
        DeductionLedgerReport $report,
    ): JsonResponse {
        return response()->json([
            'success' => true,
            ...$report->detail($employee->id, $this->validateRange($request)),
        ]);
    }

    /**
     * A year of payroll summarised per client.
     */
    public function clientSummary(Request $request, ClientYearSummaryReport $report): JsonResponse
    {
        $validated = $request->validate([
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'client' => ['nullable', 'string', 'max:255'],
        ]);

        return response()->json([
            'success' => true,
            ...$report->run($validated),
        ]);
    }

    /**
     * A from/to range, with `to` required to be on or after `from`.
     *
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    private function validateRange(Request $request, array $extra = []): array
    {
        return $request->validate(array_merge([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after_or_equal:from'],
        ], $extra));
    }

    /**
     * The distinct non-empty values of one employee column.
     *
     * @return array<int, string>
     */
    private function distinct(string $column): array
    {
        return Employee::query()
            ->whereNotNull($column)
            ->where($column, '!=', '')
            ->distinct()
            ->orderBy($column)
            ->pluck($column)
            ->all();
    }
}
