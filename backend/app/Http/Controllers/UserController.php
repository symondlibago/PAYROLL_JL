<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Who can sign in, and what each of them can reach.
 *
 * Reads need `users.view`; everything that changes an account needs
 * `users.manage`. Both can be granted to a restricted account, which is how a
 * sub administrator exists at all — the limits that keep that safe are split
 * between two places:
 *
 *   - GuardsAccessGrants (in the form requests) holds the rules about roles and
 *     about granting access you do not hold.
 *   - This class holds the three that need the target account in hand: you
 *     cannot manage an account more privileged than your own, you cannot edit
 *     your own access here, and the last administrator standing cannot be
 *     demoted or switched off.
 *
 * Accounts are never deleted, only deactivated. A deleted user would leave
 * their entries in the audit trail pointing at nobody, and for payroll that
 * history is the reason the trail exists.
 */
class UserController extends Controller
{
    /**
     * Every account, plus the catalogue the tick list is built from.
     *
     * The catalogue travels with the list so the screen cannot show a page that
     * the API does not actually gate on, which is what would happen if the
     * frontend kept its own copy.
     */
    public function index(): JsonResponse
    {
        $users = User::query()
            // Administrators first, then alphabetical — the list is read to
            // answer "who has access to what", and that is the useful order.
            ->orderByRaw("CASE WHEN role = ? THEN 0 ELSE 1 END", [User::ROLE_ADMIN])
            ->orderBy('name')
            ->get()
            ->map(fn (User $user): array => $user->toManagementArray());

        return response()->json([
            'success' => true,
            'data' => $users,
            'meta' => [
                'modules' => Permissions::registry(),
                'presets' => Permissions::PRESETS,
                'roles' => [
                    [
                        'value' => User::ROLE_ADMIN,
                        'label' => 'Administrator',
                        'description' => 'Full access to everything, including pages added '
                            .'in future. Cannot be restricted.',
                    ],
                    [
                        'value' => User::ROLE_STAFF,
                        'label' => 'Restricted user',
                        'description' => 'Reaches only the pages ticked below, and nothing else.',
                    ],
                ],
            ],
        ]);
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $user = User::create($this->withoutIrrelevantPermissions($request->validated()));

        return response()->json([
            'success' => true,
            'message' => 'User created.',
            'data' => $user->toManagementArray(),
        ], 201);
    }

    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $actor = $request->user();
        $changes = $request->changes();

        if ($user->is($actor)) {
            return $this->refuse(
                'You cannot change your own role or access here. Your name, email, password '
                    .'and PIN are on the Settings page.',
            );
        }

        if ($refusal = $this->refusalToManage($actor, $user)) {
            return $refusal;
        }

        $nextRole = $changes['role'] ?? $user->role;
        $nextActive = array_key_exists('is_active', $changes)
            ? (bool) $changes['is_active']
            : $user->isActive();

        if ($this->wouldStrandTheSystem($user, $nextRole, $nextActive)) {
            return $this->lastAdminRefusal();
        }

        $removePin = $request->shouldRemovePin();

        DB::transaction(function () use ($user, $changes, $removePin): void {
            $attributes = $this->withoutIrrelevantPermissions($changes, $user);

            if ($removePin) {
                // Null, not a hash of nothing — hasPin() checks the column is
                // filled, so anything else would leave them just as locked out.
                $attributes['pin'] = null;
            }

            $user->update($attributes);

            // A password somebody else set, a cleared PIN, or an account
            // switched off must not leave an already-signed-in browser
            // working. Changing which pages they can reach needs no such step:
            // access is resolved from the database on every request, so a tick
            // removed now applies to the next thing they click.
            if (array_key_exists('password', $changes) || $removePin || ! $user->isActive()) {
                $user->tokens()->delete();
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'User updated.',
            'data' => $user->fresh()->toManagementArray(),
        ]);
    }

    /**
     * Switch an account on or off.
     *
     * Separate from update() so revoking somebody's access is one click and one
     * confirmation rather than a trip through the whole edit form.
     */
    public function updateStatus(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate(['is_active' => ['required', 'boolean']]);
        $isActive = (bool) $validated['is_active'];

        if ($user->is($request->user())) {
            return $this->refuse('You cannot deactivate your own account.');
        }

        if ($refusal = $this->refusalToManage($request->user(), $user)) {
            return $refusal;
        }

        if ($this->wouldStrandTheSystem($user, $user->role, $isActive)) {
            return $this->lastAdminRefusal();
        }

        DB::transaction(function () use ($user, $isActive): void {
            $user->update(['is_active' => $isActive]);

            if (! $isActive) {
                // Ends every session they currently have open, rather than
                // waiting for a 12-hour token to expire on its own.
                $user->tokens()->delete();
            }
        });

        return response()->json([
            'success' => true,
            'message' => $isActive
                ? $user->name.' can sign in again.'
                : $user->name.' has been deactivated and signed out everywhere.',
            'data' => $user->fresh()->toManagementArray(),
        ]);
    }

    /* ---------------------------------------------------------------------- */
    /* Guards                                                                 */
    /* ---------------------------------------------------------------------- */

    /**
     * A restricted account with `users.manage` may only act on accounts no more
     * privileged than itself.
     *
     * Without this, a sub administrator could edit a full administrator — change
     * their password and sign in as them — and so hold every ability by proxy.
     */
    private function refusalToManage(?User $actor, User $target): ?JsonResponse
    {
        if (! $actor || $actor->isAdmin()) {
            return null;
        }

        if ($target->isAdmin()) {
            return $this->refuse(
                'Only an administrator can manage another administrator account.',
            );
        }

        if (! $actor->hasAllPermissions($target->abilities())) {
            return $this->refuse(
                'This account has access that you do not have yourself, so you cannot '
                    .'manage it. Ask an administrator.',
            );
        }

        return null;
    }

    /**
     * True if applying this change would leave the system with no administrator
     * who can sign in.
     *
     * A backstop, not the primary defence. As things stand it cannot fire: an
     * administrator can only be demoted or switched off by another
     * administrator, who is by definition still an active administrator
     * afterwards. It is kept because the day somebody relaxes the self-edit rule
     * above, this is the only thing standing between a careless click and a
     * system nobody can administer — and there is no recovery from that short of
     * editing the database by hand.
     */
    private function wouldStrandTheSystem(User $target, string $nextRole, bool $nextActive): bool
    {
        $isLosingAdmin = $target->isAdmin()
            && $target->isActive()
            && ($nextRole !== User::ROLE_ADMIN || ! $nextActive);

        if (! $isLosingAdmin) {
            return false;
        }

        return User::query()
            ->where('role', User::ROLE_ADMIN)
            ->where('is_active', true)
            ->whereKeyNot($target->getKey())
            ->doesntExist();
    }

    /**
     * Drop the tick list for an account that is, or is becoming, an administrator.
     *
     * Administrators resolve their abilities from the live catalogue, so storing
     * a snapshot would be dead data that silently goes stale the next time a page
     * is added. Clearing it also means a demotion back to restricted starts from
     * a blank slate rather than from whatever was ticked long ago.
     *
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    private function withoutIrrelevantPermissions(array $attributes, ?User $existing = null): array
    {
        $role = $attributes['role'] ?? $existing?->role;

        if ($role === User::ROLE_ADMIN) {
            $attributes['permissions'] = null;
        }

        return $attributes;
    }

    private function lastAdminRefusal(): JsonResponse
    {
        return $this->refuse(
            'This is the only administrator who can still sign in. Give somebody else '
                .'administrator access first, or nobody will be able to manage the system.',
        );
    }

    /**
     * 422 with the message mirrored into `errors` so the edit form can show it
     * against the field rather than only as a banner.
     */
    private function refuse(string $message, string $field = 'user'): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => $message,
            'errors' => [$field => [$message]],
        ], 422);
    }
}
