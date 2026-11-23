<?php

namespace App\Http\Requests;

use App\Models\User;

/**
 * Setting or replacing the 6-digit PIN.
 *
 * A 6-digit PIN has only a million possibilities, so it is never a substitute
 * for the account password — it is a short confirmation code. The current
 * password is required to set one, and the PIN itself is stored as a bcrypt
 * hash by the `pin` cast on the User model.
 */
class UpdatePinRequest extends ApiFormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $length = User::PIN_LENGTH;

        return [
            'current_password' => ['required', 'current_password'],
            'pin' => [
                'required',
                'confirmed',
                'digits:'.$length,
            ],
        ];
    }

    /**
     * Strip anything that is not a digit, so "123 456" and "123-456" are both
     * accepted as the obvious thing.
     */
    protected function prepareForValidation(): void
    {
        foreach (['pin', 'pin_confirmation'] as $field) {
            if ($this->filled($field)) {
                $this->merge([$field => preg_replace('/\D/', '', (string) $this->input($field))]);
            }
        }
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'current_password.current_password' => 'That is not your current password.',
            'pin.digits' => 'The PIN must be exactly '.User::PIN_LENGTH.' digits.',
            'pin.confirmed' => 'The two PINs do not match.',
        ];
    }
}
