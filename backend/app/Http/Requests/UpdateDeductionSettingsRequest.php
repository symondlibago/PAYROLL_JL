<?php

namespace App\Http\Requests;

/**
 * Bulk save from the Deduction Settings page.
 *
 * The page shows every benefit at once and saves them together, so a partial
 * write can never leave half the table updated.
 *
 * `key` identifies the row; it is not editable, because it is the name of the
 * office_payrolls column the setting fills.
 */
class UpdateDeductionSettingsRequest extends ApiFormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'settings' => ['required', 'array', 'min:1'],
            'settings.*.key' => ['required', 'string', 'exists:deduction_settings,key'],
            'settings.*.amount' => ['required', 'numeric', 'min:0', 'max:9999999.99'],
            'settings.*.apply_to_all' => ['required', 'boolean'],
            'settings.*.is_active' => ['required', 'boolean'],
            // Null means "this benefit has no employer counterpart".
            'settings.*.employer_multiplier' => ['nullable', 'numeric', 'min:0', 'max:999.999'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'settings.*.key.exists' => 'Unknown deduction type.',
            'settings.*.amount.min' => 'A deduction amount cannot be negative.',
        ];
    }
}
