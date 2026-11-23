<?php

namespace App\Http\Requests\Concerns;

use App\Models\User;
use App\Support\Permissions;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;

/**
 * The rules that stop the user-management screen from becoming a way to
 * promote yourself.
 *
 * Reaching that screen requires `users.manage`, which an administrator can
 * grant to a restricted account — that is exactly what a "sub admin" is. But a
 * restricted account holding it must not be able to use it to acquire access it
 * was never given, so:
 *
 *   1. Only an administrator can create or edit an administrator. Otherwise the
 *      first thing a sub admin would do is make themselves one.
 *   2. Nobody can grant an ability they do not hold themselves. Otherwise a sub
 *      admin with no payroll access could create a second account that has it
 *      and sign in as that instead.
 *   3. A restricted account must end up with at least one page ticked, or there
 *      is nothing for them to open after signing in.
 *
 * Administrators hold every ability, so rule 2 never restricts them.
 *
 * Two further rules need the target account and live in UserController, where
 * they can be reported precisely: you cannot edit your own access here (Settings
 * is where you change your own details), and the last active administrator can
 * be neither demoted nor switched off.
 *
 * Shared by StoreUserRequest and UpdateUserRequest, which differ only in which
 * fields are required and whose uniqueness is being checked.
 */
trait GuardsAccessGrants
{
    /**
     * The role the account will have once this request is applied: the
     * submitted one, falling back to the existing one on an edit.
     */
    abstract protected function resolvedRole(): ?string;

    /**
     * The ability set the account will be stored with once this request is
     * applied, normalized. On an edit with no `permissions` field, that is
     * whatever it already had.
     *
     * @return array<int, string>
     */
    abstract protected function resolvedPermissions(): array;

    /**
     * Fold the submitted ticks into a clean, ordered set before anything else
     * looks at them, so what gets validated is exactly what gets stored.
     */
    protected function prepareForValidation(): void
    {
        if ($this->has('permissions')) {
            $this->merge([
                'permissions' => Permissions::normalize($this->input('permissions')),
            ]);
        }
    }

    /**
     * Rules for the access fields. `$required` is false on an edit, where
     * leaving a field out means "do not change it".
     *
     * @return array<string, mixed>
     */
    protected function accessRules(bool $required): array
    {
        $presence = $required ? 'required' : 'sometimes';

        return [
            'role' => [$presence, Rule::in(User::ROLES)],
            // Never `required`: an administrator's ticks are irrelevant, since
            // the role already carries everything.
            'permissions' => ['sometimes', 'array'],
            'permissions.*' => ['string'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $actor = $this->user();

            // Already refused by the route middleware; nothing to add here.
            if (! $actor) {
                return;
            }

            if ($this->resolvedRole() === User::ROLE_ADMIN && ! $actor->isAdmin()) {
                $validator->errors()->add(
                    'role',
                    'Only an administrator can create or edit an administrator account.',
                );

                return;
            }

            if ($this->resolvedRole() === User::ROLE_STAFF && $this->resolvedPermissions() === []) {
                $validator->errors()->add(
                    'permissions',
                    'Tick at least one page, or there is nothing for this person to open '
                        .'after they sign in.',
                );
            }

            // An omitted `permissions` field changes nothing, so it is not a grant.
            if (! $this->has('permissions')) {
                return;
            }

            $notTheirs = array_diff($this->resolvedPermissions(), $actor->abilities());

            if ($notTheirs !== []) {
                $validator->errors()->add('permissions', 'You can only grant access you hold '
                    .'yourself. Not yours to give: '
                    .implode('; ', array_map(
                        static fn (string $ability): string => Permissions::label($ability),
                        $notTheirs,
                    )).'.');
            }
        });
    }

    /**
     * @return array<string, string>
     */
    protected function accessMessages(): array
    {
        return [
            'role.in' => 'Role must be one of: '.implode(', ', User::ROLES).'.',
            'permissions.array' => 'Page access must be sent as a list.',
            'username.regex' => 'Usernames may only contain letters, numbers, dots, dashes '
                .'and underscores.',
            'username.unique' => 'That username is already taken.',
            'email.unique' => 'An account with that email address already exists.',
        ];
    }
}
