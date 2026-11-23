<?php

namespace App\Support;

/**
 * The canonical list of what a user account can be allowed to do.
 *
 * This is the single source of truth for access control. The API middleware,
 * the user-management screen's tick list and the frontend's navigation all read
 * from here, so a page can never be gated on an ability that does not exist and
 * a new ability can never be invented in only one of the three places.
 *
 * ---------------------------------------------------------------------------
 * Adding a page
 * ---------------------------------------------------------------------------
 *  1. Add a module below with at least a `view` ability.
 *  2. Put `->middleware('permission:<module>.<ability>')` on its routes.
 *  3. Add the matching constant to frontend/src/lib/permissions.js and give the
 *     sidebar entry an `ability`.
 *
 * Nothing else is needed: the tick list on the Users page is generated from
 * this file, so the new page appears there on its own.
 *
 * ---------------------------------------------------------------------------
 * Shape
 * ---------------------------------------------------------------------------
 * An ability key is `<module>.<action>`. Every module has a `view` action,
 * which is what "can this person open the page at all" means. Any other action
 * implies `view` — granting someone the right to edit payroll without the right
 * to look at it is not a state worth being able to represent, so normalize()
 * fills it in rather than letting the two drift apart.
 *
 * The account's own Settings page is deliberately absent: everybody may change
 * their own name, password and PIN, and nobody can reach anyone else's.
 */
final class Permissions
{
    /**
     * Declaration order is display order on the Users page.
     *
     * @var array<string, array{label: string, path: string, summary: string, abilities: array<string, array{label: string, description: string}>}>
     */
    public const MODULES = [
        'dashboard' => [
            'label' => 'Dashboard',
            'path' => '/',
            'summary' => 'Totals for the latest pay period and anything needing attention.',
            'abilities' => [
                'view' => [
                    'label' => 'Open the dashboard',
                    'description' => 'Shows payroll and employee figures, so the cards for '
                        .'each will stay hidden unless that area is also ticked.',
                ],
            ],
        ],

        'payroll' => [
            'label' => 'Office Payroll',
            'path' => '/payroll',
            'summary' => 'Processing payroll, editing records and generating reports.',
            'abilities' => [
                'view' => [
                    'label' => 'Open the page and read records',
                    'description' => 'Includes exporting payslips and the other PDF reports.',
                ],
                'manage' => [
                    'label' => 'Process, edit and delete payroll',
                    'description' => 'Single and bulk processing, changing a record and '
                        .'moving it through Pending, Released and the rest.',
                ],
                'close' => [
                    'label' => 'Close and reopen pay periods',
                    'description' => 'Closing locks every record in the period so it can no '
                        .'longer be edited. Reopening unlocks it, and is audited.',
                ],
            ],
        ],

        'employees' => [
            'label' => 'Employees',
            'path' => '/employees',
            'summary' => 'The workforce list, rates and government ID numbers.',
            'abilities' => [
                'view' => [
                    'label' => 'Open the page and read the list',
                    'description' => 'Includes rates, bank details and SSS, PhilHealth, '
                        .'Pag-IBIG and TIN numbers.',
                ],
                'manage' => [
                    'label' => 'Add, edit and archive employees',
                    'description' => 'Archiving keeps the employee and their payroll history; '
                        .'nothing is permanently removed.',
                ],
            ],
        ],

        'deductions' => [
            'label' => 'Deduction Settings',
            'path' => '/deductions',
            'summary' => 'The standing SSS, PhilHealth, Pag-IBIG and other amounts that '
                .'pre-fill every payroll.',
            'abilities' => [
                'view' => [
                    'label' => 'Open the page and read the amounts',
                    'description' => '',
                ],
                'manage' => [
                    'label' => 'Change the amounts and what applies to all',
                    'description' => 'Affects what every future payroll is pre-filled with, '
                        .'for every employee.',
                ],
            ],
        ],

        'reports' => [
            'label' => 'Reports',
            'path' => '/reports',
            'summary' => '13th month pay, deduction totals per employee, and the yearly '
                .'summary per client.',
            'abilities' => [
                'view' => [
                    'label' => 'Open and export the reports',
                    'description' => 'These read across every pay period of a year, so they '
                        .'show salary figures for the whole workforce.',
                ],
            ],
        ],

        'users' => [
            'label' => 'Users & Access',
            'path' => '/users',
            'summary' => 'Who can sign in, and which pages each of them can reach.',
            'abilities' => [
                'view' => [
                    'label' => 'See the list of users',
                    'description' => '',
                ],
                'manage' => [
                    'label' => 'Add users and change their access',
                    'description' => 'A user granted this can only pass on access they hold '
                        .'themselves, and can never create an administrator.',
                ],
            ],
        ],

        'audit' => [
            'label' => 'Audit Trail',
            'path' => '/audit',
            'summary' => 'Every change anybody has made, who made it and when.',
            'abilities' => [
                'view' => [
                    'label' => 'Read the audit trail',
                    'description' => 'The trail cannot be edited or deleted by anyone, '
                        .'including administrators.',
                ],
            ],
        ],
    ];

    /** The action that means "may open this page at all". */
    public const ACTION_VIEW = 'view';

    /**
     * Ready-made starting points, so common cases do not have to be ticked out
     * one box at a time. Offered as a starting point only — the result is an
     * ordinary set of ticks that can then be adjusted.
     *
     * @var array<int, array{key: string, label: string, description: string, abilities: array<int, string>}>
     */
    public const PRESETS = [
        [
            'key' => 'read_only',
            'label' => 'Read-only',
            'description' => 'Can look at payroll, employees and deduction amounts, '
                .'but change nothing.',
            'abilities' => [
                'dashboard.view', 'payroll.view', 'employees.view', 'deductions.view',
                'reports.view',
            ],
        ],
        [
            'key' => 'payroll_clerk',
            'label' => 'Payroll clerk',
            'description' => 'Processes payroll. Cannot close periods, edit employees or '
                .'change deduction amounts.',
            'abilities' => [
                'dashboard.view', 'payroll.view', 'payroll.manage',
                'employees.view', 'deductions.view', 'reports.view',
            ],
        ],
        [
            'key' => 'payroll_officer',
            'label' => 'Payroll officer',
            'description' => 'Runs payroll end to end: employees, deductions, reports and '
                .'closing the period.',
            'abilities' => [
                'dashboard.view', 'payroll.view', 'payroll.manage', 'payroll.close',
                'employees.view', 'employees.manage', 'deductions.view', 'deductions.manage',
                'reports.view',
            ],
        ],
    ];

    /**
     * Every ability that exists, in declaration order.
     *
     * @return array<int, string>
     */
    public static function all(): array
    {
        static $abilities = null;

        if ($abilities !== null) {
            return $abilities;
        }

        $abilities = [];

        foreach (self::MODULES as $module => $definition) {
            foreach (array_keys($definition['abilities']) as $action) {
                $abilities[] = $module.'.'.$action;
            }
        }

        return $abilities;
    }

    public static function exists(string $ability): bool
    {
        return in_array($ability, self::all(), true);
    }

    /**
     * The module an ability belongs to, or null if there is no such ability.
     */
    public static function moduleOf(string $ability): ?string
    {
        if (! self::exists($ability)) {
            return null;
        }

        return strstr($ability, '.', true) ?: null;
    }

    /**
     * Clean up a submitted set of abilities.
     *
     * Unknown keys are dropped rather than rejected — an ability removed from
     * this file must not leave old stored rows unusable. Duplicates go, `view`
     * is added wherever a stronger ability implies it, and the result comes back
     * in declaration order so two equivalent sets are always stored identically
     * and the audit trail does not record a reordering as a change.
     *
     * @param  iterable<mixed>|null  $granted
     * @return array<int, string>
     */
    public static function normalize(mixed $granted): array
    {
        if (! is_iterable($granted)) {
            return [];
        }

        $wanted = [];

        foreach ($granted as $ability) {
            if (! is_string($ability) || ! self::exists($ability)) {
                continue;
            }

            $wanted[$ability] = true;

            // Any ability beyond `view` is meaningless without the page itself.
            $module = self::moduleOf($ability);
            if ($module !== null) {
                $wanted[$module.'.'.self::ACTION_VIEW] = true;
            }
        }

        return array_values(array_filter(
            self::all(),
            static fn (string $ability): bool => isset($wanted[$ability]),
        ));
    }

    /**
     * A readable name for one ability, e.g. "Office Payroll — Close and reopen
     * pay periods". For error messages, which are read by payroll staff rather
     * than by developers.
     */
    public static function label(string $ability): string
    {
        $module = self::moduleOf($ability);

        if ($module === null) {
            return $ability;
        }

        $action = substr($ability, strlen($module) + 1);

        return self::MODULES[$module]['label'].' — '.self::MODULES[$module]['abilities'][$action]['label'];
    }

    /**
     * The whole catalogue, in the shape the user-management screen renders.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function registry(): array
    {
        $modules = [];

        foreach (self::MODULES as $module => $definition) {
            $abilities = [];

            foreach ($definition['abilities'] as $action => $meta) {
                $abilities[] = [
                    'key' => $module.'.'.$action,
                    'action' => $action,
                    'label' => $meta['label'],
                    'description' => $meta['description'],
                    'is_view' => $action === self::ACTION_VIEW,
                ];
            }

            $modules[] = [
                'key' => $module,
                'label' => $definition['label'],
                'path' => $definition['path'],
                'summary' => $definition['summary'],
                'abilities' => $abilities,
            ];
        }

        return $modules;
    }
}
