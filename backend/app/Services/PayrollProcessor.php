<?php

namespace App\Services;

use App\Models\DeductionSetting;
use App\Models\Employee;
use App\Models\OfficePayroll;

/**
 * Turns an employee plus a set of inputs into a payroll record.
 *
 * Used by every path that creates payroll — one employee at a time and the
 * bulk queue — so they can never build a record differently.
 */
class PayrollProcessor
{
    public function __construct(private readonly PayrollCalculator $calculator)
    {
    }

    /**
     * Employer-share configuration, read once per request.
     *
     * @var array<string, array{column: string, multiplier: float}>|null
     */
    private ?array $employerShareRules = null;

    /**
     * Standing deduction defaults, read once per request.
     *
     * @var array<string, float>|null
     */
    private ?array $deductionDefaults = null;

    /**
     * @return array<string, array{column: string, multiplier: float}>
     */
    public function employerShareRules(): array
    {
        // Fall back to the built-in rules if the settings table is empty, so a
        // fresh install still computes employer shares the way it always did.
        return $this->employerShareRules ??= DeductionSetting::employerShareRules()
            ?: PayrollCalculator::DEFAULT_EMPLOYER_SHARE_RULES;
    }

    /**
     * @return array<string, float>
     */
    public function deductionDefaults(): array
    {
        return $this->deductionDefaults ??= DeductionSetting::defaultsForPayroll();
    }

    /**
     * Apply the standing deduction defaults to a set of inputs.
     *
     * An explicitly supplied value always wins — the defaults only fill fields
     * the operator left blank, so overriding one employee's SSS stays possible.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function withDefaults(array $input): array
    {
        foreach ($this->deductionDefaults() as $column => $amount) {
            $supplied = $input[$column] ?? null;

            if ($supplied === null || $supplied === '') {
                $input[$column] = $amount;
            }
        }

        return $input;
    }

    /**
     * Build the full attribute set for a new payroll record.
     *
     * The employee's name, position, group, code and rates are snapshotted, so
     * a later rename, transfer or raise never rewrites a historical payslip.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function build(Employee $employee, array $input): array
    {
        $computed = $this->calculator->compute(
            (float) $employee->rate,
            (float) $employee->hourly_rate,
            $this->withDefaults($input),
            $this->employerShareRules(),
        );

        return array_merge($computed, [
            'employee_id' => $employee->id,
            'employee_name' => $employee->name,
            'employee_group' => $employee->group,
            'employee_code' => $employee->id_number ?? '',
            'position' => $employee->position,

            'pay_period_start' => $input['pay_period_start'] ?? null,
            'pay_period_end' => $input['pay_period_end'] ?? null,
            'mode_of_payment' => $input['mode_of_payment'] ?? $this->defaultModeOfPayment($employee),
            'status' => $input['status'] ?? OfficePayroll::STATUS_PENDING,
            'allowance_remarks' => $input['allowance_remarks'] ?? null,
            'others_deduction_remarks' => $input['others_deduction_remarks'] ?? null,
        ]);
    }

    /**
     * Recompute an existing record from its stored inputs plus any changes.
     *
     * Rates come from the record, not the employee: a payroll belongs to a
     * period that has already happened, so a later raise must not reprice it.
     *
     * @param  array<string, mixed>  $changes
     * @return array<string, mixed>
     */
    public function recompute(OfficePayroll $payroll, array $changes): array
    {
        $inputFields = array_merge(
            PayrollCalculator::ATTENDANCE_FIELDS,
            PayrollCalculator::DEDUCTION_FIELDS,
            ['allowance_amount', 'ecola', 'adjustment_1', 'adjustment_2'],
        );

        $merged = array_merge($payroll->only($inputFields), $changes);

        return $this->calculator->compute(
            (float) $payroll->daily_rate,
            (float) $payroll->hourly_rate,
            $merged,
            $this->employerShareRules(),
        );
    }

    /**
     * Pay by the employee's bank where it is one we support, otherwise cash.
     */
    private function defaultModeOfPayment(Employee $employee): string
    {
        return in_array($employee->bank_type, OfficePayroll::MODES_OF_PAYMENT, true)
            ? $employee->bank_type
            : 'Cash';
    }
}
