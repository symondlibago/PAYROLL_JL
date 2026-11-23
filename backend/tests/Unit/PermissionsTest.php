<?php

namespace Tests\Unit;

use App\Support\Permissions;
use PHPUnit\Framework\TestCase;

/**
 * The ability catalogue and the rules for cleaning up a submitted set of ticks.
 *
 * Pure logic, no database: these are the guarantees the rest of the access
 * system is built on, and they are worth pinning down on their own.
 */
class PermissionsTest extends TestCase
{
    public function test_every_module_has_a_view_ability(): void
    {
        foreach (Permissions::MODULES as $module => $definition) {
            $this->assertArrayHasKey(
                Permissions::ACTION_VIEW,
                $definition['abilities'],
                "Module [{$module}] has no `view` ability, so there is no way to say "
                    .'whether its page can be opened at all.'
            );
        }
    }

    public function test_ability_keys_are_unique(): void
    {
        $abilities = Permissions::all();

        $this->assertSame(array_unique($abilities), $abilities);
    }

    public function test_every_preset_refers_only_to_real_abilities(): void
    {
        foreach (Permissions::PRESETS as $preset) {
            foreach ($preset['abilities'] as $ability) {
                $this->assertTrue(
                    Permissions::exists($ability),
                    "Preset [{$preset['key']}] grants [{$ability}], which does not exist."
                );
            }
        }
    }

    public function test_a_preset_is_already_normalized(): void
    {
        // A preset that needed normalizing would show the person a tick list
        // that does not match what pressing Save actually stores.
        foreach (Permissions::PRESETS as $preset) {
            $this->assertSame(
                Permissions::normalize($preset['abilities']),
                $preset['abilities'],
                "Preset [{$preset['key']}] is missing an implied ability or is out of order."
            );
        }
    }

    public function test_managing_something_implies_being_able_to_view_it(): void
    {
        $this->assertSame(
            ['payroll.view', 'payroll.manage'],
            Permissions::normalize(['payroll.manage']),
        );
    }

    public function test_closing_a_period_implies_viewing_payroll(): void
    {
        $this->assertContains('payroll.view', Permissions::normalize(['payroll.close']));
    }

    public function test_unknown_abilities_are_dropped_rather_than_kept(): void
    {
        $this->assertSame(
            ['employees.view'],
            Permissions::normalize(['employees.view', 'payroll.launch_rockets', 'nonsense']),
        );
    }

    public function test_non_string_entries_are_ignored(): void
    {
        $this->assertSame(
            ['employees.view'],
            Permissions::normalize(['employees.view', 42, null, ['nested']]),
        );
    }

    public function test_duplicates_collapse(): void
    {
        $this->assertSame(
            ['employees.view'],
            Permissions::normalize(['employees.view', 'employees.view']),
        );
    }

    public function test_the_result_is_always_in_catalogue_order(): void
    {
        // Two people ticking the same boxes in a different order must produce
        // an identical stored value, or the audit trail reports a reordering as
        // a change in access.
        $this->assertSame(
            Permissions::normalize(['employees.view', 'payroll.view', 'dashboard.view']),
            Permissions::normalize(['dashboard.view', 'employees.view', 'payroll.view']),
        );
    }

    public function test_anything_that_is_not_a_list_normalizes_to_nothing(): void
    {
        $this->assertSame([], Permissions::normalize(null));
        $this->assertSame([], Permissions::normalize('payroll.view'));
        $this->assertSame([], Permissions::normalize(7));
    }

    public function test_module_of_rejects_an_ability_that_does_not_exist(): void
    {
        $this->assertSame('payroll', Permissions::moduleOf('payroll.manage'));
        $this->assertNull(Permissions::moduleOf('payroll.invented'));
        $this->assertNull(Permissions::moduleOf('garbage'));
    }

    public function test_a_label_names_both_the_area_and_the_action(): void
    {
        $this->assertSame(
            'Office Payroll — Close and reopen pay periods',
            Permissions::label('payroll.close'),
        );
    }

    public function test_the_registry_covers_every_ability(): void
    {
        $fromRegistry = [];

        foreach (Permissions::registry() as $module) {
            foreach ($module['abilities'] as $ability) {
                $fromRegistry[] = $ability['key'];
            }
        }

        $this->assertSame(Permissions::all(), $fromRegistry);
    }
}
