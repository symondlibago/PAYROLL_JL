<?php

namespace App\Http\Requests;

use App\Models\OfficePayroll;
use App\Services\PayrollCalculator;
use Illuminate\Validation\Rule;

/**
 * Shared rules for the attendance / premium / deduction inputs.
 *
 * Only inputs are validated here. Every monetary result (basic_salary,
 * gross_pay, total_deductions, net_pay, employer shares...) is computed by
 * PayrollCalculator and can never be supplied by the client, so a crafted
 * request cannot change what an employee is paid without changing the inputs
 * that justify it.
 */
abstract class OfficePayrollRequest extends ApiFormRequest
{
    /**
     * Day/hour and overtime inputs: non-negative numbers, optional.
     *
     * @return array<string, mixed>
     */
    protected function attendanceRules(): array
    {
        $rules = [];

        foreach (PayrollCalculator::ATTENDANCE_FIELDS as $field) {
            $rules[$field] = ['nullable', 'numeric', 'min:0', 'max:99999.99'];
        }

        // Days worked is the one attendance figure a payroll cannot be without.
        $rules['total_days_worked'] = ['required', 'numeric', 'min:0', 'max:99999.99'];

        return $rules;
    }

    /**
     * Deduction inputs. All optional, all non-negative.
     *
     * @return array<string, mixed>
     */
    protected function deductionRules(): array
    {
        $rules = [];

        foreach (PayrollCalculator::DEDUCTION_FIELDS as $field) {
            $rules[$field] = ['nullable', 'numeric', 'min:0', 'max:9999999.99'];
        }

        return $rules;
    }

    /**
     * Flat earnings and free-text remarks.
     *
     * Adjustments allow negatives on purpose — they are correction lines.
     *
     * @return array<string, mixed>
     */
    protected function earningsRules(): array
    {
        return [
            'allowance_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'allowance_remarks' => ['nullable', 'string', 'max:255'],
            'ecola' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'adjustment_1' => ['nullable', 'numeric', 'min:-9999999.99', 'max:9999999.99'],
            'adjustment_2' => ['nullable', 'numeric', 'min:-9999999.99', 'max:9999999.99'],
            'others_deduction_remarks' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * Period, payment mode and workflow status.
     *
     * @return array<string, mixed>
     */
    protected function periodRules(): array
    {
        return [
            'pay_period_start' => ['required', 'date'],
            'pay_period_end' => ['required', 'date', 'after_or_equal:pay_period_start'],
            'mode_of_payment' => ['nullable', Rule::in(OfficePayroll::MODES_OF_PAYMENT)],
            'status' => ['nullable', Rule::in(OfficePayroll::STATUSES)],
        ];
    }
}
