<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Per-account page access, and the limits on who may hand it out.
 *
 * Two things are being proved here. First, that a tick on the Users & Access
 * page actually decides what the API will answer — not just what the browser
 * draws. Second, that `users.manage` cannot be used to acquire access its holder
 * was never given, which is the whole risk in letting anyone but a full
 * administrator manage accounts.
 */
class UserManagementTest extends TestCase
{
    use RefreshDatabase;

    /** A restricted account that may manage users but has no payroll access. */
    private function subAdmin(array $extra = []): User
    {
        return User::factory()
            ->withPermissions(array_merge(['users.view', 'users.manage'], $extra))
            ->create();
    }

    /**
     * @return array<string, mixed>
     */
    private function newUserPayload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'Ana Reyes',
            'username' => 'areyes',
            'email' => 'ana@example.com',
            'password' => 'Password1234',
            'password_confirmation' => 'Password1234',
            'role' => User::ROLE_STAFF,
            'permissions' => ['payroll.view'],
        ], $overrides);
    }

    /* ---------------------------------------------------------------------- */
    /* What an account can reach                                              */
    /* ---------------------------------------------------------------------- */

    public function test_an_administrator_holds_every_ability(): void
    {
        $admin = User::factory()->admin()->create();

        $this->assertSame(Permissions::all(), $admin->abilities());
        $this->assertTrue($admin->hasPermission('audit.view'));
    }

    public function test_an_administrator_keeps_everything_even_with_an_empty_column(): void
    {
        // Abilities resolve from the live catalogue, so a page added after this
        // account was created is theirs without a migration.
        $admin = User::factory()->admin()->create(['permissions' => []]);

        $this->assertTrue($admin->hasPermission('users.manage'));
    }

    public function test_a_restricted_account_holds_only_what_is_ticked(): void
    {
        $user = User::factory()->withPermissions(['payroll.view'])->create();

        $this->assertSame(['payroll.view'], $user->abilities());
        $this->assertFalse($user->hasPermission('payroll.manage'));
        $this->assertFalse($user->hasPermission('audit.view'));
    }

    public function test_a_page_refuses_an_account_without_the_ability(): void
    {
        $this->actingAs(User::factory()->withPermissions(['payroll.view'])->create(), 'sanctum')
            ->getJson('/api/employees')
            ->assertForbidden()
            ->assertJsonPath('success', false);
    }

    public function test_the_refusal_names_the_area_rather_than_the_ability_key(): void
    {
        $response = $this->actingAs(
            User::factory()->withPermissions(['payroll.view'])->create(), 'sanctum'
        )->getJson('/api/audit-logs');

        $response->assertForbidden();
        $this->assertStringContainsString('Audit Trail', $response->json('message'));
    }

    public function test_viewing_payroll_does_not_allow_changing_it(): void
    {
        $this->actingAs(User::factory()->withPermissions(['payroll.view'])->create(), 'sanctum')
            ->postJson('/api/office-payrolls', [])
            ->assertForbidden();
    }

    public function test_processing_payroll_does_not_allow_closing_the_period(): void
    {
        // Running payroll and signing the books off are separate jobs, so they
        // are separate abilities.
        $clerk = User::factory()->withPermissions(['payroll.manage'])->create();

        $this->actingAs($clerk, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-11-01', 'to' => '2026-11-15'])
            ->assertForbidden();
    }

    public function test_closing_is_allowed_once_the_ability_is_granted(): void
    {
        $officer = User::factory()->withPermissions(['payroll.manage', 'payroll.close'])->create();

        // 422, not 403: the ability got them past the gate and into the rule
        // about there being nothing in this period to close. That is the
        // difference being asserted — refused by the business logic rather than
        // by access control.
        $this->actingAs($officer, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-11-01', 'to' => '2026-11-15'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'There is nothing to close in that period — it has '
                .'no payroll, or everything in it is already closed.');
    }

    public function test_everybody_can_always_reach_their_own_settings(): void
    {
        // Changing your own name or password is not something that can be
        // ticked away, or an account could be left unable to fix its password.
        $this->actingAs(User::factory()->withoutPermissions()->create(), 'sanctum')
            ->getJson('/api/profile')
            ->assertSuccessful();
    }

    public function test_an_account_with_nothing_ticked_can_reach_no_page(): void
    {
        $nobody = User::factory()->withoutPermissions()->create();

        foreach (['/api/employees', '/api/office-payrolls', '/api/deduction-settings', '/api/users'] as $path) {
            $this->actingAs($nobody, 'sanctum')->getJson($path)->assertForbidden();
        }
    }

    public function test_the_session_response_reports_the_effective_abilities(): void
    {
        $user = User::factory()->withPermissions(['payroll.manage'])->create();

        $this->actingAs($user, 'sanctum')
            ->getJson('/api/user')
            ->assertSuccessful()
            // `manage` implies `view`, and the browser needs the resolved set to
            // know which navigation to draw.
            ->assertJsonPath('user.permissions', ['payroll.view', 'payroll.manage']);
    }

    public function test_removing_an_ability_takes_effect_on_the_next_request(): void
    {
        $user = User::factory()->withPermissions(['employees.view'])->create();

        $this->actingAs($user, 'sanctum')->getJson('/api/employees')->assertSuccessful();

        $user->update(['permissions' => []]);

        // No sign-out needed: access is resolved from the database every time.
        $this->actingAs($user->fresh(), 'sanctum')->getJson('/api/employees')->assertForbidden();
    }

    /* ---------------------------------------------------------------------- */
    /* The users list                                                         */
    /* ---------------------------------------------------------------------- */

    public function test_the_user_list_requires_users_view(): void
    {
        $this->actingAs(User::factory()->withPermissions(['payroll.view'])->create(), 'sanctum')
            ->getJson('/api/users')
            ->assertForbidden();
    }

    public function test_the_user_list_ships_the_tick_catalogue_with_it(): void
    {
        $response = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/users')
            ->assertSuccessful();

        // The screen builds its tick list from this, so it can never offer a
        // page the API does not gate on.
        $this->assertCount(count(Permissions::MODULES), $response->json('meta.modules'));
        $this->assertNotEmpty($response->json('meta.presets'));
        $this->assertNotEmpty($response->json('meta.roles'));
    }

    public function test_the_user_list_never_includes_a_password_or_pin_hash(): void
    {
        $withPin = User::factory()->create(['pin' => '123456']);

        $response = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson('/api/users')
            ->assertSuccessful();

        $this->assertStringNotContainsString('password', $response->getContent());
        $this->assertStringNotContainsString('$2y$', $response->getContent());

        // Whether a PIN is set is useful to show; the hash itself is nobody's business.
        $listed = collect($response->json('data'))->firstWhere('id', $withPin->id);
        $this->assertTrue($listed['has_pin']);
        $this->assertArrayNotHasKey('pin', $listed);
    }

    /* ---------------------------------------------------------------------- */
    /* Creating accounts                                                      */
    /* ---------------------------------------------------------------------- */

    public function test_an_administrator_can_create_a_restricted_account(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload([
                'permissions' => ['payroll.manage', 'employees.view'],
            ]))
            ->assertCreated()
            ->assertJsonPath('data.granted_permissions', [
                'payroll.view', 'payroll.manage', 'employees.view',
            ]);
    }

    public function test_creating_an_account_requires_users_manage(): void
    {
        // `users.view` alone is a read: it shows who has access, not how to
        // change it.
        $this->actingAs(User::factory()->withPermissions(['users.view'])->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload())
            ->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => 'ana@example.com']);
    }

    public function test_a_restricted_account_must_have_at_least_one_page(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload(['permissions' => []]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('permissions');
    }

    public function test_an_administrator_needs_no_ticks(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload([
                'role' => User::ROLE_ADMIN,
                'permissions' => [],
            ]))
            ->assertCreated();

        // Stored empty, resolved as everything.
        $created = User::where('email', 'ana@example.com')->sole();
        $this->assertNull($created->permissions);
        $this->assertSame(Permissions::all(), $created->abilities());
    }

    public function test_ticks_sent_for_an_administrator_are_not_stored(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload([
                'role' => User::ROLE_ADMIN,
                'permissions' => ['payroll.view'],
            ]))
            ->assertCreated();

        $this->assertNull(User::where('email', 'ana@example.com')->sole()->permissions);
    }

    public function test_unknown_abilities_are_dropped_on_the_way_in(): void
    {
        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload([
                'permissions' => ['payroll.view', 'payroll.wire_money_to_me'],
            ]))
            ->assertCreated();

        $this->assertSame(
            ['payroll.view'],
            User::where('email', 'ana@example.com')->sole()->permissions,
        );
    }

    /* ---------------------------------------------------------------------- */
    /* A sub administrator cannot climb                                       */
    /* ---------------------------------------------------------------------- */

    public function test_a_sub_administrator_can_create_an_account_within_its_own_access(): void
    {
        $this->actingAs($this->subAdmin(['payroll.view']), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload(['permissions' => ['payroll.view']]))
            ->assertCreated();
    }

    public function test_a_sub_administrator_cannot_create_an_administrator(): void
    {
        $this->actingAs($this->subAdmin(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload(['role' => User::ROLE_ADMIN]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('role');

        $this->assertDatabaseMissing('users', ['email' => 'ana@example.com']);
    }

    public function test_a_sub_administrator_cannot_grant_access_it_does_not_hold(): void
    {
        // Otherwise the way round a missing tick is to create a second account
        // that has it and sign in as that instead.
        $this->actingAs($this->subAdmin(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload([
                'permissions' => ['payroll.view', 'payroll.manage'],
            ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('permissions');

        $this->assertDatabaseMissing('users', ['email' => 'ana@example.com']);
    }

    public function test_the_grant_refusal_names_the_access_in_plain_words(): void
    {
        $response = $this->actingAs($this->subAdmin(), 'sanctum')
            ->postJson('/api/users', $this->newUserPayload(['permissions' => ['audit.view']]));

        $this->assertStringContainsString(
            'Audit Trail',
            implode(' ', $response->json('errors.permissions')),
        );
    }

    public function test_a_sub_administrator_cannot_edit_an_administrator(): void
    {
        // Changing an administrator's password would mean signing in as one.
        $target = User::factory()->admin()->create();

        $this->actingAs($this->subAdmin(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['name' => 'Renamed'])
            ->assertStatus(422);

        $this->assertSame($target->name, $target->fresh()->name);
    }

    public function test_a_sub_administrator_cannot_edit_a_more_privileged_account(): void
    {
        $target = User::factory()->withPermissions(['audit.view'])->create();

        $this->actingAs($this->subAdmin(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['name' => 'Renamed'])
            ->assertStatus(422);
    }

    public function test_a_sub_administrator_cannot_deactivate_a_more_privileged_account(): void
    {
        $target = User::factory()->withPermissions(['audit.view'])->create();

        $this->actingAs($this->subAdmin(), 'sanctum')
            ->patchJson("/api/users/{$target->id}/status", ['is_active' => false])
            ->assertStatus(422);

        $this->assertTrue($target->fresh()->isActive());
    }

    public function test_a_sub_administrator_can_edit_an_account_within_its_access(): void
    {
        $target = User::factory()->withPermissions(['users.view'])->create();

        $this->actingAs($this->subAdmin(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['name' => 'Renamed'])
            ->assertSuccessful();

        $this->assertSame('Renamed', $target->fresh()->name);
    }

    public function test_nobody_can_change_their_own_access_here(): void
    {
        // Settings is where you change your own details. Allowing it here would
        // let any holder of users.manage tick every box for themselves.
        $actor = $this->subAdmin();

        $this->actingAs($actor, 'sanctum')
            ->patchJson("/api/users/{$actor->id}", [
                'role' => User::ROLE_STAFF,
                'permissions' => ['users.view', 'users.manage', 'payroll.manage'],
            ])
            ->assertStatus(422);

        $this->assertFalse($actor->fresh()->hasPermission('payroll.manage'));
    }

    public function test_an_administrator_cannot_demote_themselves_either(): void
    {
        $admin = User::factory()->admin()->create();
        User::factory()->admin()->create();

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/users/{$admin->id}", ['role' => User::ROLE_STAFF])
            ->assertStatus(422);

        $this->assertTrue($admin->fresh()->isAdmin());
    }

    /* ---------------------------------------------------------------------- */
    /* Editing                                                                */
    /* ---------------------------------------------------------------------- */

    public function test_an_administrator_can_change_which_pages_somebody_reaches(): void
    {
        $target = User::factory()->withPermissions(['payroll.view'])->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", [
                'permissions' => ['employees.view', 'employees.manage'],
            ])
            ->assertSuccessful();

        $this->assertSame(['employees.view', 'employees.manage'], $target->fresh()->permissions);
    }

    public function test_an_omitted_field_is_left_alone(): void
    {
        $target = User::factory()->withPermissions(['payroll.view'])->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['name' => 'Just A Rename'])
            ->assertSuccessful();

        $fresh = $target->fresh();
        $this->assertSame('Just A Rename', $fresh->name);
        $this->assertSame(['payroll.view'], $fresh->permissions);
    }

    public function test_promoting_to_administrator_clears_the_stored_ticks(): void
    {
        $target = User::factory()->withPermissions(['payroll.view'])->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['role' => User::ROLE_ADMIN])
            ->assertSuccessful();

        // Stale ticks would be dead data, and would come back on a later demotion.
        $this->assertNull($target->fresh()->permissions);
    }

    public function test_demoting_an_administrator_requires_saying_what_they_keep(): void
    {
        $target = User::factory()->admin()->create();
        User::factory()->admin()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['role' => User::ROLE_STAFF])
            ->assertStatus(422)
            ->assertJsonValidationErrors('permissions');
    }

    public function test_an_administrator_can_reset_somebody_elses_password(): void
    {
        // The self-service reset link needs a working mailer, which a small
        // office may not have.
        $target = User::factory()->create();
        $target->createToken('old-session');

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", [
                'password' => 'BrandNewPass99',
                'password_confirmation' => 'BrandNewPass99',
            ])
            ->assertSuccessful();

        // Whoever was signed in as them is signed out. Checked before the sign
        // in below, which would itself mint a token.
        $this->assertSame(0, $target->fresh()->tokens()->count());

        $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'BrandNewPass99',
        ])->assertSuccessful();
    }

    /* ---------------------------------------------------------------------- */
    /* Forgotten PINs                                                         */
    /* ---------------------------------------------------------------------- */

    public function test_a_forgotten_pin_can_be_cleared_by_an_administrator(): void
    {
        // Without this an account is unrecoverable: the PIN is demanded after
        // the password at sign-in, removing one needs the Settings page, and
        // the Settings page is behind the PIN.
        $target = User::factory()->create(['pin' => '123456']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertSuccessful()
            ->assertJsonPath('data.has_pin', false);

        $this->assertFalse($target->fresh()->hasPin());
    }

    public function test_a_cleared_pin_is_null_and_not_a_hash_of_nothing(): void
    {
        // The column has a `hashed` cast. If null were hashed on the way in,
        // the column would be filled, hasPin() would still be true, and the
        // person would remain locked out with nothing on screen explaining it.
        $target = User::factory()->create(['pin' => '123456']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertSuccessful();

        $this->assertNull($target->fresh()->getAttributes()['pin']);
        $this->assertDatabaseHas('users', ['id' => $target->id, 'pin' => null]);
    }

    public function test_clearing_a_pin_returns_sign_in_to_one_step(): void
    {
        $target = User::factory()->create(['pin' => '123456']);

        // Before: the password alone is not enough.
        $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertSuccessful()->assertJsonPath('requires_pin', true);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertSuccessful();

        // After: straight in, and they can set a new PIN from Settings.
        $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertSuccessful()->assertJsonStructure(['token']);
    }

    public function test_clearing_a_pin_signs_them_out_everywhere(): void
    {
        $target = User::factory()->create(['pin' => '123456']);
        $target->createToken('phone');

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertSuccessful();

        $this->assertSame(0, $target->fresh()->tokens()->count());
    }

    public function test_not_asking_to_remove_a_pin_leaves_it_alone(): void
    {
        $target = User::factory()->create(['pin' => '123456']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['name' => 'Just A Rename'])
            ->assertSuccessful();

        $this->assertTrue($target->fresh()->hasPin());
    }

    public function test_remove_pin_false_leaves_it_alone(): void
    {
        $target = User::factory()->create(['pin' => '123456']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => false])
            ->assertSuccessful();

        $this->assertTrue($target->fresh()->hasPin());
    }

    public function test_an_administrator_cannot_set_somebody_elses_pin(): void
    {
        // A PIN chosen by somebody else is known to them, which is not a
        // second factor. Only the account holder sets one, from Settings.
        $target = User::factory()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['pin' => '999999'])
            ->assertSuccessful();

        $this->assertFalse($target->fresh()->hasPin());
    }

    public function test_clearing_a_pin_is_recorded_in_the_audit_trail(): void
    {
        $target = User::factory()->create(['pin' => '123456']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertSuccessful();

        $entry = \App\Models\AuditLog::query()
            ->where('auditable_type', User::class)
            ->where('auditable_id', $target->id)
            ->where('event', 'updated')
            ->latest('id')
            ->first();

        $this->assertNotNull($entry, 'Clearing a PIN must leave a trace.');
        $this->assertArrayHasKey('pin', $entry->new_values);
        // Recorded as having changed, with the value itself never logged.
        $this->assertSame('[redacted]', $entry->new_values['pin']);
    }

    public function test_a_sub_administrator_cannot_clear_the_pin_of_a_more_privileged_account(): void
    {
        $target = User::factory()->withPermissions(['audit.view'])->create(['pin' => '123456']);

        $this->actingAs($this->subAdmin(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['remove_pin' => true])
            ->assertStatus(422);

        $this->assertTrue($target->fresh()->hasPin());
    }

    public function test_a_blank_password_field_keeps_the_current_one(): void
    {
        $target = User::factory()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", [
                'name' => 'Renamed',
                'password' => null,
                'password_confirmation' => null,
            ])
            ->assertSuccessful();

        $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertSuccessful();
    }

    public function test_a_username_cannot_be_taken_from_another_account(): void
    {
        $taken = User::factory()->create(['username' => 'taken']);
        $target = User::factory()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['username' => $taken->username])
            ->assertStatus(422)
            ->assertJsonValidationErrors('username');
    }

    public function test_keeping_your_own_username_is_not_a_conflict(): void
    {
        $target = User::factory()->create(['username' => 'unchanged']);

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", [
                'username' => 'unchanged',
                'name' => 'Renamed',
            ])
            ->assertSuccessful();
    }

    /* ---------------------------------------------------------------------- */
    /* Never lock everybody out                                               */
    /* ---------------------------------------------------------------------- */

    public function test_an_administrator_can_be_demoted_while_another_remains(): void
    {
        $actor = User::factory()->admin()->create();
        $spare = User::factory()->admin()->create();

        $this->actingAs($actor, 'sanctum')
            ->patchJson("/api/users/{$spare->id}", [
                'role' => User::ROLE_STAFF,
                'permissions' => ['payroll.view'],
            ])
            ->assertSuccessful();

        $this->assertFalse($spare->fresh()->isAdmin());
    }

    public function test_an_administrator_can_be_switched_off_while_another_remains(): void
    {
        $actor = User::factory()->admin()->create();
        $spare = User::factory()->admin()->create();

        $this->actingAs($actor, 'sanctum')
            ->patchJson("/api/users/{$spare->id}/status", ['is_active' => false])
            ->assertSuccessful();

        $this->assertFalse($spare->fresh()->isActive());
    }

    public function test_a_demoted_administrator_loses_access_at_once(): void
    {
        $spare = User::factory()->admin()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$spare->id}", [
                'role' => User::ROLE_STAFF,
                'permissions' => ['payroll.view'],
            ])
            ->assertSuccessful();

        $this->actingAs($spare->fresh(), 'sanctum')
            ->getJson('/api/audit-logs')
            ->assertForbidden();
    }

    /**
     * The three rules together leave no reachable way to remove the last
     * administrator, which is what this proves: an administrator can only be
     * demoted or switched off by another administrator, and that other one is
     * by definition still there afterwards.
     *
     * UserController also carries an explicit last-administrator check. It
     * cannot fire while the self-edit rule stands, and is kept as a backstop in
     * case that rule is ever relaxed — there is no recovery from a system with
     * no administrator short of editing the database by hand.
     */
    public function test_an_administrator_is_never_left_without_a_peer_to_demote_them(): void
    {
        $sole = User::factory()->admin()->create();
        $subAdmin = $this->subAdmin();
        $sleeping = User::factory()->admin()->inactive()->create();

        // Themselves: refused, role and status alike.
        $this->actingAs($sole, 'sanctum')
            ->patchJson("/api/users/{$sole->id}", ['role' => User::ROLE_STAFF])
            ->assertStatus(422);

        $this->actingAs($sole, 'sanctum')
            ->patchJson("/api/users/{$sole->id}/status", ['is_active' => false])
            ->assertStatus(422);

        // A sub administrator: refused, however much else it may manage.
        $this->actingAs($subAdmin, 'sanctum')
            ->patchJson("/api/users/{$sole->id}/status", ['is_active' => false])
            ->assertStatus(422);

        // A deactivated administrator: refused at the door, so it cannot act
        // at all, let alone on the last one still standing.
        $this->actingAs($sleeping, 'sanctum')
            ->patchJson("/api/users/{$sole->id}/status", ['is_active' => false])
            ->assertUnauthorized();

        $fresh = $sole->fresh();
        $this->assertTrue($fresh->isAdmin());
        $this->assertTrue($fresh->isActive());
    }

    /* ---------------------------------------------------------------------- */
    /* Deactivation                                                           */
    /* ---------------------------------------------------------------------- */

    public function test_deactivating_an_account_signs_it_out_everywhere(): void
    {
        $target = User::factory()->create();
        $target->createToken('phone');
        $target->createToken('laptop');

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}/status", ['is_active' => false])
            ->assertSuccessful();

        // Every session ends now, rather than whenever a 12-hour token happens
        // to expire. That a surviving token would also be refused is covered by
        // test_a_token_issued_before_deactivation_stops_working.
        $this->assertSame(0, $target->fresh()->tokens()->count());
    }

    public function test_a_deactivated_account_cannot_sign_in(): void
    {
        $target = User::factory()->inactive()->create();

        $response = $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertForbidden();

        $this->assertStringContainsString('deactivated', $response->json('message'));
        $response->assertJsonMissingPath('token');
    }

    public function test_a_deactivated_account_is_refused_even_with_the_right_pin(): void
    {
        $target = User::factory()->create(['pin' => '123456']);

        $first = $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertSuccessful();

        // Switched off between the password step and the PIN step.
        $target->update(['is_active' => false]);

        $this->postJson('/api/login/pin', [
            'pin_token' => $first->json('pin_token'),
            'pin' => '123456',
        ])->assertForbidden();
    }

    public function test_a_token_issued_before_deactivation_stops_working(): void
    {
        $target = User::factory()->create();
        $token = $target->createToken('laptop')->plainTextToken;

        // Straight to the column, bypassing the token revocation the endpoint
        // does — this is the backstop being tested.
        $target->update(['is_active' => false]);

        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/user')
            ->assertUnauthorized();
    }

    public function test_a_deactivated_account_holds_no_abilities(): void
    {
        $target = User::factory()->admin()->inactive()->create();

        $this->assertSame([], $target->abilities());
        $this->assertFalse($target->hasPermission('payroll.view'));
    }

    public function test_reactivating_an_account_restores_sign_in(): void
    {
        $target = User::factory()->inactive()->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}/status", ['is_active' => true])
            ->assertSuccessful();

        $this->postJson('/api/login', [
            'login' => $target->username,
            'password' => 'password',
        ])->assertSuccessful()->assertJsonStructure(['token']);
    }

    public function test_nobody_can_deactivate_themselves(): void
    {
        $admin = User::factory()->admin()->create();
        User::factory()->admin()->create();

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/users/{$admin->id}/status", ['is_active' => false])
            ->assertStatus(422);

        $this->assertTrue($admin->fresh()->isActive());
    }

    /* ---------------------------------------------------------------------- */
    /* Audit                                                                  */
    /* ---------------------------------------------------------------------- */

    public function test_an_access_change_is_recorded_in_the_audit_trail(): void
    {
        $target = User::factory()->withPermissions(['payroll.view'])->create();

        $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->patchJson("/api/users/{$target->id}", ['permissions' => ['audit.view']])
            ->assertSuccessful();

        $this->assertDatabaseHas('audit_logs', [
            'auditable_type' => User::class,
            'auditable_id' => $target->id,
            'event' => 'updated',
        ]);
    }
}
