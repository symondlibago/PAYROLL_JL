<?php

namespace App\Http\Requests;

use App\Models\Employee;
use Illuminate\Validation\Rule;

class StoreEmployeeRequest extends ApiFormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            // Core identity
            'name' => ['required', 'string', 'max:255'],
            'position' => ['required', 'string', 'max:255'],
            'status' => ['required', Rule::in(Employee::STATUSES)],
            'id_number' => ['nullable', 'string', 'max:50', 'unique:employees,id_number'],
            'group' => ['nullable', 'string', 'max:255'],

            // Personal
            'age' => ['nullable', 'integer', 'min:15', 'max:100'],
            'birthday' => ['nullable', 'date', 'before:today'],
            'phone_number' => ['nullable', 'string', 'max:32'],
            'address' => ['nullable', 'string', 'max:1000'],

            // Pay. hourly_rate is always derived from `rate`, never accepted as input.
            'rate' => ['required', 'numeric', 'min:0', 'max:999999.99'],
            'monthly_rate' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'date_started' => ['nullable', 'date'],
            'year_started' => ['nullable', 'integer', 'min:1950', 'max:2100'],

            // Government IDs and banking
            'sss' => ['nullable', 'string', 'max:32'],
            'philhealth' => ['nullable', 'string', 'max:32'],
            'pagibig' => ['nullable', 'string', 'max:32'],
            'tin' => ['nullable', 'string', 'max:32'],
            'bank_type' => ['nullable', 'string', 'max:64'],
            'bank_account_number' => ['nullable', 'string', 'max:64'],
            'client_name' => ['nullable', 'string', 'max:255'],
            'department_location' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'id_number.unique' => 'Another employee already uses this ID number.',
            'rate.required' => 'A daily rate is required — the hourly rate is derived from it.',
        ];
    }
}
