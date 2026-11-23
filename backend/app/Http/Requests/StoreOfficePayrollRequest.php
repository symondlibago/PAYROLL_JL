<?php

namespace App\Http\Requests;

use App\Models\OfficePayroll;
use Illuminate\Validation\Validator;

class StoreOfficePayrollRequest extends OfficePayrollRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return array_merge(
            ['employee_id' => ['required', 'integer', 'exists:employees,id']],
            $this->periodRules(),
            $this->attendanceRules(),
            $this->earningsRules(),
            $this->deductionRules(),
        );
    }

    /**
     * Guard against processing the same employee twice for the same pay period.
     *
     * This is the application-level stand-in for a database unique constraint —
     * see the note in 2026_11_20_000001_add_payroll_lookup_indexes.php.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            // whereDate, not where: a Carbon instance binds as a full datetime
            // and would never match a stored calendar date.
            $alreadyProcessed = OfficePayroll::query()
                ->where('employee_id', $this->input('employee_id'))
                ->whereDate('pay_period_start', $this->date('pay_period_start'))
                ->whereDate('pay_period_end', $this->date('pay_period_end'))
                ->exists();

            if ($alreadyProcessed) {
                $validator->errors()->add(
                    'employee_id',
                    'This employee already has a payroll record for that pay period.'
                );
            }
        });
    }
}
