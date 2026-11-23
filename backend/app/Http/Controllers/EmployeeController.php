<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreEmployeeRequest;
use App\Http\Requests\UpdateEmployeeRequest;
use App\Models\Employee;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class EmployeeController extends Controller
{
    /**
     * List employees, newest first.
     *
     * Archived employees are excluded unless ?archived=1 is passed.
     * Supports ?status=Office|Site and ?search=.
     */
    public function index(Request $request): JsonResponse
    {
        $employees = Employee::query()
            ->when($request->boolean('archived'), fn ($query) => $query->onlyTrashed())
            ->status($request->string('status')->toString() ?: null)
            ->search($request->string('search')->toString() ?: null)
            ->orderByDesc('created_at')
            ->get();

        return response()->json(['success' => true, 'data' => $employees]);
    }

    public function store(StoreEmployeeRequest $request): JsonResponse
    {
        // hourly_rate is derived in Employee::booted(), never taken from input.
        $employee = Employee::create($request->validated());

        return response()->json([
            'success' => true,
            'message' => 'Employee created successfully',
            'data' => $employee,
        ], 201);
    }

    public function show(Employee $employee): JsonResponse
    {
        return response()->json(['success' => true, 'data' => $employee]);
    }

    public function update(UpdateEmployeeRequest $request, Employee $employee): JsonResponse
    {
        $employee->update($request->validated());

        return response()->json([
            'success' => true,
            'message' => 'Employee updated successfully',
            'data' => $employee->fresh(),
        ]);
    }

    /**
     * Archive an employee.
     *
     * A soft delete, so payroll history is untouched — office_payrolls cascades
     * on a real delete, which used to mean removing an employee silently erased
     * every payslip ever issued to them. An archived employee drops out of the
     * listings and the payroll picker but keeps all their records, and can be
     * restored.
     */
    public function destroy(Employee $employee): JsonResponse
    {
        $employee->delete();

        $payrollCount = $employee->officePayrolls()->count();

        return response()->json([
            'success' => true,
            'message' => $payrollCount > 0
                ? "{$employee->name} archived. Their {$payrollCount} payroll record(s) are kept."
                : "{$employee->name} archived.",
        ]);
    }

    /**
     * Bring an archived employee back.
     */
    public function restore(int $employee): JsonResponse
    {
        $record = Employee::onlyTrashed()->findOrFail($employee);
        $record->restore();

        return response()->json([
            'success' => true,
            'message' => "{$record->name} restored.",
            'data' => $record,
        ]);
    }
}
