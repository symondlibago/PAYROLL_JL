<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreOfficePayrollRequest;
use App\Http\Requests\UpdateOfficePayrollRequest;
use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Services\PayrollProcessor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class OfficePayrollController extends Controller
{
    public function __construct(private readonly PayrollProcessor $processor)
    {
    }

    /**
     * List payroll records, newest first.
     *
     * Each row arrives with the employee context the payroll table and the
     * report generators need (client, department, bank, government IDs), so the
     * frontend no longer has to download every employee to join against them.
     *
     * Filters: ?status= ?employee_id= ?from= ?to= ?search=
     */
    public function index(Request $request): JsonResponse
    {
        $payrolls = OfficePayroll::query()
            ->with(['employee:'.implode(',', Employee::PAYROLL_CONTEXT_COLUMNS)])
            ->status($request->string('status')->toString() ?: null)
            ->search($request->string('search')->toString() ?: null)
            ->periodBetween(
                $request->string('from')->toString() ?: null,
                $request->string('to')->toString() ?: null,
            )
            ->when(
                $request->filled('employee_id'),
                fn ($query) => $query->where('employee_id', $request->integer('employee_id'))
            )
            ->orderByDesc('created_at')
            ->get();

        return response()->json(['success' => true, 'data' => $payrolls]);
    }

    /**
     * Process payroll for one employee and one pay period.
     *
     * Deduction amounts left blank are filled from the Deduction Settings page
     * for every benefit flagged "apply to all"; anything supplied here wins.
     */
    public function store(StoreOfficePayrollRequest $request): JsonResponse
    {
        $data = $request->validated();

        $payroll = DB::transaction(function () use ($data): OfficePayroll {
            // Lock the employee row so two concurrent submissions cannot both
            // read the same rate and race each other into duplicate records.
            $employee = Employee::query()
                ->whereKey($data['employee_id'])
                ->lockForUpdate()
                ->firstOrFail();

            return OfficePayroll::create($this->processor->build($employee, $data));
        });

        return response()->json([
            'success' => true,
            'message' => 'Payroll created',
            'data' => $this->withContext($payroll),
        ], 201);
    }

    public function show(OfficePayroll $officePayroll): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => $this->withContext($officePayroll),
        ]);
    }

    /**
     * Update an existing payroll record and recompute every derived total.
     *
     * Rates come from the snapshot stored on the record, not the employee's
     * current rate — see PayrollProcessor::recompute().
     */
    public function update(UpdateOfficePayrollRequest $request, OfficePayroll $officePayroll): JsonResponse
    {
        if ($officePayroll->isLocked()) {
            return $this->refuseLocked();
        }

        $changes = $request->validated();

        $payroll = DB::transaction(function () use ($changes, $officePayroll): OfficePayroll {
            $computed = $this->processor->recompute($officePayroll, $changes);

            // Only period, mode, status and remarks are writable alongside the
            // computed figures — never the employee snapshot or the lock.
            $passthrough = array_intersect_key($changes, array_flip([
                'pay_period_start',
                'pay_period_end',
                'mode_of_payment',
                'status',
                'allowance_remarks',
                'others_deduction_remarks',
            ]));

            $officePayroll->update(array_merge($computed, $passthrough));

            return $officePayroll->fresh();
        });

        return response()->json([
            'success' => true,
            'message' => 'Payroll updated',
            'data' => $this->withContext($payroll),
        ]);
    }

    /**
     * Move a payroll record through the release workflow.
     *
     * Separate from update() so flipping a status does not re-run the whole
     * computation.
     */
    public function updateStatus(Request $request, OfficePayroll $officePayroll): JsonResponse
    {
        if ($officePayroll->isLocked()) {
            return $this->refuseLocked();
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(OfficePayroll::STATUSES)],
        ]);

        $officePayroll->update(['status' => $validated['status']]);

        return response()->json([
            'success' => true,
            'message' => "Status updated to {$validated['status']}",
            'data' => $officePayroll,
        ]);
    }

    /**
     * Archive a payroll record.
     *
     * A soft delete: the row stays, so a deletion made in error is recoverable
     * and the audit trail still points at something real.
     */
    public function destroy(OfficePayroll $officePayroll): JsonResponse
    {
        if ($officePayroll->isLocked()) {
            return $this->refuseLocked();
        }

        $officePayroll->delete();

        return response()->json([
            'success' => true,
            'message' => 'Payroll record deleted.',
        ]);
    }

    /**
     * The deduction defaults the payroll form pre-fills with.
     */
    public function deductionDefaults(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => $this->processor->deductionDefaults(),
        ]);
    }

    private function withContext(OfficePayroll $payroll): OfficePayroll
    {
        return $payroll->load(['employee:'.implode(',', Employee::PAYROLL_CONTEXT_COLUMNS)]);
    }

    /**
     * 423 Locked: the record belongs to a pay period that has been signed off.
     */
    private function refuseLocked(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'This payroll record belongs to a closed pay period and can no longer '
                .'be changed. Reopen the period first if it really has to be edited.',
        ], 423);
    }
}
