/**
 * The ability keys this app gates on.
 *
 * These mirror App\Support\Permissions on the backend, which is the real
 * authority: the API refuses a request the signed-in account has no ability for
 * regardless of what the browser does. What this file is for is hiding
 * navigation and buttons that would only lead to a 403.
 *
 * Adding a page means adding its key here, giving the sidebar entry an
 * `ability`, and adding it to PAGE_ORDER below. The tick list on the Users page
 * is not listed here at all — it comes down from the API with the user list, so
 * it can never offer a page the API does not actually gate on.
 */

export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',

  PAYROLL_VIEW: 'payroll.view',
  PAYROLL_MANAGE: 'payroll.manage',
  PAYROLL_CLOSE: 'payroll.close',

  EMPLOYEES_VIEW: 'employees.view',
  EMPLOYEES_MANAGE: 'employees.manage',

  DEDUCTIONS_VIEW: 'deductions.view',
  DEDUCTIONS_MANAGE: 'deductions.manage',

  REPORTS_VIEW: 'reports.view',

  USERS_VIEW: 'users.view',
  USERS_MANAGE: 'users.manage',

  AUDIT_VIEW: 'audit.view',
}

/**
 * Where to send somebody who has just signed in, in order of preference.
 *
 * A restricted account may well have no dashboard access, and landing them on a
 * page that immediately says "no access" is a poor way to start. The first entry
 * they hold the ability for wins.
 *
 * Settings is last and needs no ability: everyone can always change their own
 * details, so there is always somewhere to land.
 */
export const PAGE_ORDER = [
  { path: '/', ability: PERMISSIONS.DASHBOARD_VIEW },
  { path: '/payroll', ability: PERMISSIONS.PAYROLL_VIEW },
  { path: '/employees', ability: PERMISSIONS.EMPLOYEES_VIEW },
  { path: '/deductions', ability: PERMISSIONS.DEDUCTIONS_VIEW },
  { path: '/reports', ability: PERMISSIONS.REPORTS_VIEW },
  { path: '/users', ability: PERMISSIONS.USERS_VIEW },
  { path: '/audit', ability: PERMISSIONS.AUDIT_VIEW },
  { path: '/settings', ability: null },
]

/**
 * The first page the given account can actually open.
 *
 * @param {(ability: string) => boolean} can
 * @returns {string}
 */
export function firstAllowedPath(can) {
  const match = PAGE_ORDER.find((page) => page.ability === null || can(page.ability))

  return match?.path ?? '/settings'
}

/**
 * How many of a module's abilities an account holds, for the summary column on
 * the Users page.
 *
 * @param {string[]} granted
 * @param {{key: string, abilities: {key: string}[]}} module
 */
export function moduleGrantCount(granted, module) {
  return module.abilities.filter((ability) => granted.includes(ability.key)).length
}
