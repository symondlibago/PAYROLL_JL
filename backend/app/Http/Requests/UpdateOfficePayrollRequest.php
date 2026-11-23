<?php

namespace App\Http\Requests;

use App\Models\OfficePayroll;
use Illuminate\Validation\Validator;

/**
 * Partial update of an existing payroll record.
 *
 * `employee_id` is deliberately absent: the record carries a snapshot of the
 * employee (name, position, group, code) taken at processing time, and letting a
 * request repoint it at a different employee would leave that snapshot — and the
 * rates the pay was computed from — describing the wrong person. To move a
 * payroll to another employee, delete it and process a new one.
 */
class UpdateOfficePayrollRequest extends OfficePayrollRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return $this->optional(array_merge(
            $this->periodRules(),
            $this->attendanceRules(),
            $this->earningsRules(),
            $this->deductionRules(),
        ));
    }

    /**
     * Make every rule set conditional, so a request that only changes `status`
     * is not rejected for omitting the attendance fields.
     *
     * @param  array<string, array<int, mixed>>  $rules
     * @return array<string, array<int, mixed>>
     */
    private function optional(array $rules): array
    {
        foreach ($rules as $field => $fieldRules) {
            $rules[$field] = array_merge(['sometimes'], $fieldRules);
        }

        return $rules;
    }

    /**
     * Re-check the one-payroll-per-period rule when a period boundary moves,
     * ignoring the record being edited.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            if (! $this->hasAny(['pay_period_start', 'pay_period_end'])) {
                return;
            }

            /** @var OfficePayroll $payroll */
            $payroll = $this->route('office_payroll');

            $start = $this->date('pay_period_start') ?? $payroll->pay_period_start;
            $end = $this->date('pay_period_end') ?? $payroll->pay_period_end;

            // whereDate, not where: a Carbon instance binds as a full datetime
            // and would never match a stored calendar date.
            $clashes = OfficePayroll::query()
                ->whereKeyNot($payroll->getKey())
                ->where('employee_id', $payroll->employee_id)
                ->whereDate('pay_period_start', $start)
                ->whereDate('pay_period_end', $end)
                ->exists();

            if ($clashes) {
                $validator->errors()->add(
                    'pay_period_start',
                    'This employee already has another payroll record for that pay period.'
                );
            }
        });
    }
}
