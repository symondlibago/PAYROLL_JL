<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\GuardsAccessGrants;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * Editing somebody else's account: their details, their role and which pages
 * they can reach.
 *
 * Every field is optional — an omitted field means "leave it as it is" — so the
 * same endpoint serves "rename this person" and "take payroll away from them".
 *
 * `password` is here because an administrator needs a way to get somebody back
 * in who has forgotten theirs. The self-service reset link depends on a working
 * mailer, which a small office may not have.
 *
 * Neither the PIN nor anybody's own account can be touched through this: a PIN
 * is personal and set on the Settings page, and UserController refuses an edit
 * aimed at the signed-in user.
 */
class UpdateUserRequest extends ApiFormRequest
{
    use GuardsAccessGrants;

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $id = $this->target()?->getKey();

        return array_merge($this->accessRules(required: false), [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'username' => [
                'sometimes',
                'required',
                'string',
                'min:3',
                'max:50',
                'regex:/^[A-Za-z0-9._-]+$/',
                Rule::unique('users', 'username')->ignore($id),
            ],
            'email' => [
                'sometimes',
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($id),
            ],
            // Sending the field but leaving it blank is how the edit form says
            // "keep the current password", so nullable rather than required.
            'password' => [
                'sometimes',
                'nullable',
                'confirmed',
                Password::min(10)->letters()->numbers(),
            ],

            // Clears an existing PIN. There is deliberately no way to SET one
            // from here — see shouldRemovePin().
            'remove_pin' => ['sometimes', 'boolean'],
        ]);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return $this->accessMessages();
    }

    /**
     * The attributes to apply, with a blank password dropped rather than
     * written as an empty hash.
     *
     * @return array<string, mixed>
     */
    public function changes(): array
    {
        $changes = $this->validated();

        if (blank($changes['password'] ?? null)) {
            unset($changes['password']);
        }

        // Not a column. Applied by the controller via shouldRemovePin().
        unset($changes['remove_pin']);

        return $changes;
    }

    /**
     * Whether to clear this account's sign-in PIN.
     *
     * Clearing only, never setting. A PIN is a second factor, and one chosen
     * by somebody else — and therefore known to them — is not a second factor
     * at all. Cleared, the person signs in with their password alone and sets
     * a fresh PIN themselves on the Settings page.
     *
     * This exists because a forgotten PIN is otherwise unrecoverable: the PIN
     * is demanded after the password at sign-in, and the only way to remove
     * one is from Settings, which cannot be reached without getting past it.
     * Resetting the password does not help either. Before this, the only
     * remedy was editing the database by hand.
     */
    public function shouldRemovePin(): bool
    {
        return $this->boolean('remove_pin');
    }

    public function target(): ?User
    {
        $user = $this->route('user');

        return $user instanceof User ? $user : null;
    }

    protected function resolvedRole(): ?string
    {
        $role = $this->input('role', $this->target()?->role);

        return is_string($role) ? $role : null;
    }

    /**
     * @return array<int, string>
     */
    protected function resolvedPermissions(): array
    {
        return Permissions::normalize(
            $this->has('permissions')
                ? $this->input('permissions')
                : $this->target()?->permissions,
        );
    }
}
