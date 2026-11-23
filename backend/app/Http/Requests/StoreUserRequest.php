<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\GuardsAccessGrants;
use App\Support\Permissions;
use Illuminate\Validation\Rules\Password;

/**
 * Creating an account. The route is behind `auth:sanctum` + `permission:users.manage`.
 *
 * The public /register endpoint this replaced accepted a `role` field, so anyone
 * who could reach the network could create themselves an administrator.
 *
 * See GuardsAccessGrants for the rules that stop a non-administrator with
 * `users.manage` from granting itself more than it has.
 */
class StoreUserRequest extends ApiFormRequest
{
    use GuardsAccessGrants;

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return array_merge($this->accessRules(required: true), [
            'name' => ['required', 'string', 'max:255'],
            'username' => [
                'required',
                'string',
                'min:3',
                'max:50',
                'regex:/^[A-Za-z0-9._-]+$/',
                'unique:users,username',
            ],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'confirmed', Password::min(10)->letters()->numbers()],
        ]);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return $this->accessMessages();
    }

    protected function resolvedRole(): ?string
    {
        $role = $this->input('role');

        return is_string($role) ? $role : null;
    }

    /**
     * @return array<int, string>
     */
    protected function resolvedPermissions(): array
    {
        return Permissions::normalize($this->input('permissions', []));
    }
}
