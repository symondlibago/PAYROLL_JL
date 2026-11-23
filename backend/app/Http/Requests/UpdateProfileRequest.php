<?php

namespace App\Http\Requests;

use Illuminate\Validation\Rule;

/**
 * Changing the name, username or email on your own account.
 *
 * The current password is required because username and email are both sign-in
 * identifiers: without it, anyone who found an unattended signed-in browser
 * could quietly move the account to an address they control.
 */
class UpdateProfileRequest extends ApiFormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $userId = $this->user()->id;

        return [
            'current_password' => ['required', 'current_password'],

            'name' => ['required', 'string', 'max:255'],
            'username' => [
                'required',
                'string',
                'min:3',
                'max:50',
                // Keeps usernames unambiguous next to email addresses.
                'regex:/^[A-Za-z0-9._-]+$/',
                Rule::unique('users', 'username')->ignore($userId),
            ],
            'email' => [
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($userId),
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'current_password.current_password' => 'That is not your current password.',
            'username.regex' => 'Usernames may only contain letters, numbers, dots, dashes and underscores.',
            'username.unique' => 'That username is already taken.',
            'email.unique' => 'That email address is already in use.',
        ];
    }
}
