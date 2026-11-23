<?php

namespace App\Http\Requests;

use App\Models\Employee;
use Illuminate\Validation\Rule;

/**
 * Same rules as creation, but every field is optional so a partial update is
 * allowed. Previously this endpoint had no validation at all and wrote whatever
 * it was given straight into the table.
 */
class UpdateEmployeeRequest extends ApiFormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $employeeId = $this->route('employee')?->id ?? $this->route('employee');

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'position' => ['sometimes', 'required', 'string', 'max:255'],
            'status' => ['sometimes', 'required', Rule::in(Employee::STATUSES)],
            'id_number' => [
                'sometimes', 'nullable', 'string', 'max:50',
                Rule::unique('employees', 'id_number')->ignore($employeeId),
            ],
            'group' => ['sometimes', 'nullable', 'string', 'max:255'],

            'age' => ['sometimes', 'nullable', 'integer', 'min:15', 'max:100'],
            'birthday' => ['sometimes', 'nullable', 'date', 'before:today'],
            'phone_number' => ['sometimes', 'nullable', 'string', 'max:32'],
            'address' => ['sometimes', 'nullable', 'string', 'max:1000'],

            'rate' => ['sometimes', 'required', 'numeric', 'min:0', 'max:999999.99'],
            'monthly_rate' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'date_started' => ['sometimes', 'nullable', 'date'],
            'year_started' => ['sometimes', 'nullable', 'integer', 'min:1950', 'max:2100'],

            'sss' => ['sometimes', 'nullable', 'string', 'max:32'],
            'philhealth' => ['sometimes', 'nullable', 'string', 'max:32'],
            'pagibig' => ['sometimes', 'nullable', 'string', 'max:32'],
            'tin' => ['sometimes', 'nullable', 'string', 'max:32'],
            'bank_type' => ['sometimes', 'nullable', 'string', 'max:64'],
            'bank_account_number' => ['sometimes', 'nullable', 'string', 'max:64'],
            'client_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'department_location' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'id_number.unique' => 'Another employee already uses this ID number.',
        ];
    }
}
