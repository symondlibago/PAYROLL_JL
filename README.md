# Payroll System — Job Link Provider

Philippine office payroll: employee records, pay-period processing with Labor
Code premiums, and the payslip / deduction / contribution reports that come out
of it.

- **Backend** — Laravel 10 REST API, Sanctum bearer tokens, MySQL
- **Frontend** — React 19 + Vite 6 + Tailwind 4, separate SPA

```
PAYROLL_JL/
├── backend/     Laravel API
└── frontend/    React SPA
```

## Requirements

- PHP 8.1+ and Composer
- Node 18+ and **pnpm** (the repo pins `pnpm@10.4.1`; `npm install` will not
  resolve correctly against this tree)
- MySQL 5.7+

## Setup

### Backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Create the database and point `.env` at it:

```sql
CREATE DATABASE payroll;
```

```env
DB_DATABASE=payroll
DB_USERNAME=root
DB_PASSWORD=your_password

# Origins allowed to call the API — must match where the frontend runs
FRONTEND_URLS=http://localhost:5173
```

Then migrate and create the first administrator:

```bash
php artisan migrate
php artisan db:seed
```

`db:seed` creates exactly one admin account. Its name, username, email and
starting password are the four constants at the top of
`database/seeders/AdminUserSeeder.php` — edit them first, or take the defaults
and change the password from the Settings page after signing in. Re-running the
seeder never changes an existing account.

Start it:

```bash
php artisan serve --port=8000
```

### Frontend

```bash
cd frontend
pnpm install
cp .env.example .env.local      # set VITE_API_URL if the API is not on :8000
pnpm dev
```

### What seeding creates

`php artisan db:seed` creates exactly two things:

- **One administrator account.** Its name, username, email and starting
  password are the four constants at the top of
  `database/seeders/AdminUserSeeder.php`. Edit them before seeding, then change
  the password from the Settings page after the first sign-in.
- **The deduction types** — SSS, PhilHealth, Pag-IBIG, the loan types and
  G-Bond. `PayrollProcessor` reads these at runtime for employer shares and
  deduction defaults, so payroll cannot be computed without them.

No sample employees and no payroll records. A fresh install comes up with one
login and an empty payroll. Re-running is safe: neither seeder overwrites
anything that already exists, so a second run cannot reset a password or undo
an edited rate.

## Authentication

Sign in with **either an email address or a username**, plus a password.
Successful sign-in returns a Sanctum token that the SPA stores and sends as
`Authorization: Bearer <token>`.

- Tokens expire after 12 hours (`SANCTUM_TOKEN_EXPIRATION_MINUTES`)
- Sign-in is rate limited to 5 attempts per minute per IP + identifier
- There is no public registration — accounts are created by an admin
- Forgotten passwords recover through `/forgot-password`

### The PIN step

If an account has a 6-digit PIN set (Settings → PIN), sign-in becomes two
steps:

1. `POST /api/login` with the password returns
   `{ requires_pin: true, pin_token }` — **and no API token**
2. `POST /api/login/pin` with that `pin_token` and the PIN returns the token

The token is withheld until the PIN is right, on purpose. Issuing it at step 1
and asking for the PIN in the browser would be theatre, because the thing that
actually grants access would already be in the client's hands.

The challenge lives in the cache for 5 minutes and allows 5 wrong attempts
before it is destroyed and the password has to be re-entered. It is single-use,
so a captured `pin_token` cannot buy a second token. Removing the PIN in
Settings returns sign-in to one step.

A 6-digit PIN is only a million combinations — it is a quick second gate on a
device, not a second factor and not a substitute for the password.

### Password reset needs working mail

The reset link is emailed, so **configure a real mailer before relying on it**.
With `MAIL_MAILER=log` the link is written to `storage/logs/laravel.log`
instead of being sent, which is fine for development and useless in production.

The link opens the SPA, not the API, so `FRONTEND_URL` must point at the React
app:

```env
FRONTEND_URL=http://localhost:5173
MAIL_MAILER=smtp        # log, during development
```

### Roles and page access

There are two roles. An **administrator** is unrestricted and always holds every
ability, including ones added in future releases. A **restricted user** reaches
exactly the pages ticked on their own account and nothing else.

Access is per account, not per role, because the usual reason for adding a
second person is that they should see *less*. **Users & Access** in the sidebar
is where that is set.

| Area | Abilities |
|---|---|
| Dashboard | `dashboard.view` |
| Office Payroll | `payroll.view` · `payroll.manage` · `payroll.close` |
| Employees | `employees.view` · `employees.manage` |
| Deduction Settings | `deductions.view` · `deductions.manage` |
| Reports | `reports.view` |
| Users & Access | `users.view` · `users.manage` |
| Audit Trail | `audit.view` |

`<area>.view` opens the page; `<area>.manage` lets it be changed. Closing a pay
period is deliberately separate from processing payroll — in a small office
those are rarely the same person. Anything beyond `view` implies `view`, so
"may edit payroll but may not open it" is not a state that can be stored.

The Settings page is not listed and cannot be restricted: everybody may change
their own name, email, password and PIN, and nobody can reach anyone else's.

Abilities are declared once, in [`app/Support/Permissions.php`](backend/app/Support/Permissions.php).
That file is the single source of truth: the route middleware, the tick list on
the Users page and the frontend navigation all read from it. **Adding a page:**

1. Add a module there with at least a `view` ability.
2. Put `->middleware('permission:<module>.<ability>')` on its routes.
3. Add the key to `frontend/src/lib/permissions.js` and give the sidebar entry
   an `ability`.

The tick list needs no change — it is generated from the catalogue the API sends
with the user list, so it can never offer a page the API does not gate on.

Enforcement is server-side, in the `permission` middleware. The frontend hides
navigation and buttons an account has no ability for, but that is presentation
only — the API is the thing that actually says no, and it re-reads access from
the database on every request, so removing a tick applies to the next click
rather than at the next sign-in.

#### Sub administrators

`users.manage` can be granted to a restricted account, which is what a "sub
admin" is. Three rules stop it being used to climb:

- Only an administrator can create or edit an administrator.
- Nobody can grant an ability they do not hold themselves.
- Nobody can change their own role or access — Settings is for your own details.

Between them these leave no way to remove the last administrator: an
administrator can only be demoted or switched off by another one, who is still
there afterwards.

#### Locked out

Editing a user lets an administrator **set a new password** and **clear a
forgotten PIN**.

Clearing a PIN is not a convenience — it is the only recovery there is. The PIN
is asked for *after* the password at sign-in, and the only way to remove one is
from the Settings page, which cannot be reached without getting past it.
Resetting the password does not help either, because the PIN step still
follows. Before this existed, a forgotten PIN meant editing the database by
hand.

A PIN can be cleared from here but **never set**: one chosen by somebody else is
known to them, which is not a second factor. The person signs in with their
password alone and sets a fresh PIN themselves. Both actions end every session
they have open, and both are recorded in the audit trail — as having happened,
never with the value.

#### Deactivating instead of deleting

Accounts are never deleted. Deleting one would orphan its entries in the audit
trail, and for payroll that history is the reason the trail exists. Deactivating
revokes every token immediately — so open browsers stop working, not just future
sign-ins — and is reversible, returning exactly the access they had before.

## API

Every route below `/api` except the public ones requires a valid token, an
account that has not been deactivated, and the ability the route is gated on.

| Method | Endpoint | Ability |
|---|---|---|
| POST | `/api/login` | public |
| POST | `/api/login/pin` | public (second step) |
| POST | `/api/forgot-password` · `/api/reset-password` | public |
| GET | `/api/user` | any signed in |
| POST | `/api/logout` · `/api/logout-all` | any signed in |
| GET · PUT | `/api/profile` | own account |
| PUT | `/api/profile/password` · `/api/profile/pin` | own account |
| DELETE | `/api/profile/pin` | own account |
| GET | `/api/employees` · `/api/employees/{id}` | `employees.view` |
| POST · PUT · DELETE | `/api/employees…` | `employees.manage` |
| POST | `/api/employees/{id}/restore` | `employees.manage` |
| GET | `/api/office-payrolls` · `/api/office-payrolls/{id}` | `payroll.view` |
| GET | `/api/office-payrolls/deduction-defaults` | `payroll.view` |
| GET | `/api/payroll-periods` | `payroll.view` |
| POST · PUT · DELETE | `/api/office-payrolls…` | `payroll.manage` |
| PATCH | `/api/office-payrolls/{id}/status` | `payroll.manage` |
| POST | `/api/payroll-periods/close` · `/api/payroll-periods/reopen` | `payroll.close` |
| GET | `/api/deduction-settings` | `deductions.view` |
| PUT | `/api/deduction-settings` | `deductions.manage` |
| GET | `/api/reports/options` | `reports.view` |
| GET | `/api/reports/thirteenth-month` | `reports.view` |
| GET | `/api/reports/deductions` · `/api/reports/deductions/{id}` | `reports.view` |
| GET | `/api/reports/client-summary` | `reports.view` |
| GET | `/api/users` | `users.view` |
| POST · PATCH | `/api/users` · `/api/users/{id}` | `users.manage` |
| PATCH | `/api/users/{id}/status` | `users.manage` |
| GET | `/api/audit-logs` · `/api/audit-logs/filters` | `audit.view` |

`GET /api/users` returns the accounts in `data` and the ability catalogue in
`meta.modules`, along with `meta.presets` (ready-made tick sets) and
`meta.roles`.

A request refused for lack of an ability answers **403** and names the area. A
request from a deactivated account answers **401**, so the browser clears the
stored session and returns to sign-in, where the reason is spelled out.

Listing endpoints accept filters: employees take `?status=`, `?search=` and
`?archived=1`; payrolls take `?status=`, `?employee_id=`, `?from=`, `?to=` and
`?search=`; audit logs take `?type=`, `?event=`, `?user_id=`, `?from=`, `?to=`,
`?search=` and are paginated.

## Deduction settings

**Deductions** in the sidebar holds the standing amount for each benefit — SSS,
PhilHealth, Pag-IBIG, the loans, G-Bond and so on — with an **apply to all**
tick per benefit. Every ticked benefit pre-fills automatically when payroll is
processed, so those figures are not retyped for each employee. Tick SSS and
leave Pag-IBIG unticked and that is exactly what happens: SSS fills in for
everyone, Pag-IBIG stays blank until somebody enters it.

A value typed on the payroll form always wins over the default, so one
employee's different figure is a normal override.

Changing an amount here **never rewrites payroll that has already been
processed** — each payroll record stores the amounts it was actually computed
with. That is also why there is no effective-dating here: the snapshot already
does that job. Every change is recorded in the audit trail.

The employer-share multipliers live on this page too, which is what replaced the
hardcoded `SSS × 2` in the calculator.

## Processing payroll

Three ways, depending on the situation:

**One employee** — "New payroll" on the payroll screen. The full form, for a
correction or a late starter.

**A batch** — "Bulk process". Filter by client and location, untick anyone to
leave out, and the ordinary payroll form then steps through the selection one
person at a time, saving and advancing as you go. Each employee still gets the
full form, so premiums and deductions can differ per person. Anyone who already
has payroll for the chosen period is shown but not selectable.

**Closing the books** — "Close period". Once everyone in a period has been paid,
closing it freezes every payroll record inside: editing, re-statusing and
deleting all return 423, for administrators too.

Closing is the thing that makes the audit trail mean something. Without it a
payslip from six months ago is as editable as today's, and the trail only
records that figures kept changing.

Reopening a closed period is possible — mistakes happen — but it is admin-only
and audited, so edits to closed books always leave a trace naming who made them.

> An earlier version of this had a full pay-run workflow (Draft → For Approval →
> Approved → Locked, with batch generation and a grid for attendance). It was
> removed: the ceremony suits a payroll department where the preparer and the
> approver are different people, and only the locking part earned its place
> here.

## Reports

**Reports** in the sidebar holds the three that read across pay periods, as
opposed to the Export button on the payroll page, which produces documents for
one period. Each has an on-screen table and both a PDF and an Excel export.

Every figure is aggregated in the database. A year of payroll is tens of
thousands of rows, and computing these in the browser would mean downloading all
of them to add up columns SQL can add up in one query — and would get slower
every year the system runs.

### 13th month pay

Presidential Decree 851: **total basic salary earned during the calendar year
÷ 12**, payable on or before 24 December.

Three things that formula gets wrong when people reimplement it, and which the
report handles:

- **Always ÷ 12**, never by the months actually worked. Somebody who started in
  July has half a year of basic pay in the numerator, so ÷ 12 already gives them
  half a share. Dividing by 6 would pay them a full share they have not earned.
  Part-year employees are marked with `*` so a small figure does not read as a
  bug.
- **Basic salary only.** Overtime, holiday premium, night differential,
  allowances and ECOLA are excluded by law. This system stores basic pay in its
  own column separate from each of those, so the exclusion is structural rather
  than something the report has to pick apart.
- **Tardiness** is docked on its own line rather than reduced from basic pay, so
  whether it comes out of the basis is a policy choice. Taking it out is the
  stricter reading — you are paid for service rendered — and is the default,
  with a tick to turn it off.

The report computes; it does not pay. There is no record of a 13th month having
been released, and no withholding tax: 13th month pay and other benefits are
exempt up to ₱90,000 for the year (TRAIN Law), so anyone crossing that is
flagged with `†` and the computation is left to whoever files the return.

### Deductions by employee

Everything taken from each person over a date range — contributions, G-Bond,
uniform, processing fee and every loan — as one row per employee with a column
per type. Opening a row shows the pay periods it came from with a **running
total**, which is what answers "how much of my SSS loan is left?".

Tardiness is reported alongside but kept out of the totals: it reduces net pay
but is not money collected toward anything, so folding it in would overstate
what has been paid off. Column names come from the Deduction Settings page, so
renaming a benefit there renames it here.

### Yearly summary by client

A year of payroll grouped by client, ordered by what each cost. The headline is
**total cost = gross pay + the employer share** of SSS, PhilHealth and Pag-IBIG.

That distinction is the point of the report. Net pay is what the employee
receives; gross is what they earned; neither is what the deployment cost,
because employer contributions are paid on top of gross and never come out of
anybody's pay. Billing a client from net would undercharge by the deductions
*and* the employer share.

Each client also gets a month-by-month series — a page per client in the PDF —
where seasonal patterns and one-off spikes show up. Head counts are per client,
so somebody deployed to two clients during the year counts once for each.

## Audit trail

Every create, update and delete on employees, payroll, pay runs, deduction
settings and accounts is recorded with who did it, when, from what IP, and the
before/after of the fields that changed. **Admin only**, readable at
`/audit`.

The log is append-only by construction: there is no API to modify an entry, and
the model throws if anything tries. Passwords and PINs are recorded as having
changed, with the value replaced by `[redacted]`.

Deletes are soft throughout — an archived employee keeps their payroll history
(the `office_payrolls` foreign key cascades, so a hard delete would have taken
every payslip with it) and a deleted payroll record is recoverable.

## Payroll calculation

All of it lives in **`backend/app/Services/PayrollCalculator.php`** — every
premium multiplier is a named constant there, and nothing else in the system
computes pay.

| Component | Multiplier |
|---|---|
| Sunday / rest day | 1.30 |
| Special day | 1.30 |
| Special day on rest day | 1.50 |
| Regular holiday | 2.00 |
| Regular holiday on rest day | 2.60 |
| Night differential — ordinary / rest-special / holiday | 1.10 / 1.43 / 2.20 |
| OT — regular / rest / special / special-rest / holiday | 1.25 / 1.69 / 1.69 / 1.95 / 2.60 |

Multipliers are premium-inclusive totals (2.00 means 200% of base, not base
plus 200%). Days are paid at the daily rate, hours at the hourly rate, and the
hourly rate is always `daily ÷ 8` — derived automatically, never entered.

Two things to know:

- **Every figure is computed server-side.** Totals posted by a client are
  ignored, so a crafted request cannot change someone's pay without changing
  the attendance that justifies it.
- **Employer contribution shares are placeholders** (`SSS × 2`, PhilHealth and
  Pag-IBIG × 1). Real shares come from the published contribution tables, not a
  multiple of the employee share. Verify these against current circulars before
  filing anything based on the Contributions report.

The form's live preview mirrors these rates in
`frontend/src/lib/payrollRates.js`. `tests/Unit/PayrollRateParityTest.php` reads
that file and fails the build if the two ever disagree.

## Starting it each day

Double-click **`start-payroll.bat`** in the project root. No XAMPP Control
Panel. It starts MySQL and Apache if they are not already up, backs up the
payroll database into `backups/`, prints the address to give the rest of the
office, and runs both servers **in that one window** — the API on port 8000 and
the web app on port 5173.

Output is labelled `[api]` and `[web]` so both logs are readable side by side.
**Ctrl+C stops both.** That matters: launching them as two separate background
processes would leave the PHP server orphaned and still holding port 8000 after
the window closed, which then blocks the next start.

Under the hood it is `pnpm run start` in `frontend/`, so the same thing works
from a terminal if you prefer.

Apache is not required — `php artisan serve` is the web server here. It is
started only because phpMyAdmin is useful to have. Set `START_APACHE=0` at the
top of the script to skip it and save roughly 80 MB.

### Why MySQL is a Windows service

The XAMPP MySQL and Apache are registered as services by
**`install-services.bat`**, run once as administrator.

Launched from the Control Panel, `mysqld.exe` is an ordinary program, and
Windows kills ordinary programs at shutdown rather than asking them to close.
InnoDB then replays its redo log on the next start — the
`InnoDB: Starting crash recovery` that fills `mysql_error.log` — and the day a
replay does not come out clean is the day the data folder has to be rebuilt by
hand. A service is asked to stop and is given time to flush.

The script touches no database, config file, port or password, and never
creates `C:\Windows\my.ini` (XAMPP's own installer does, and that file is
global to the machine). `uninstall-services.bat` reverses all of it.

**This MySQL is usually shared with other projects**, so nothing in
`start-payroll.bat` ever stops it — only starts it. Closing the window cannot
take another system's database down.

### Backups

Every run of `start-payroll.bat` dumps the payroll database to `backups/`,
keeping the newest 10. They are ordinary `mysqldump` files: importable through
phpMyAdmin like any export, or restorable with **`restore-database.bat`**,
which lists what is available, shows which database the chosen file writes to,
and takes a safety copy of the current data before overwriting it.

`backups/` is git-ignored — a dump contains every employee record and the
password hash of everyone who can sign in. Copy it to a USB stick or cloud
drive periodically, since it otherwise lives on the same disk as the database.

### The address is worked out automatically

There is no IP to configure. `src/lib/api.js` builds the API address from
whatever host the page was opened at: open `http://192.168.1.50:5173` and it
calls `http://192.168.1.50:8000/api`; open `http://localhost:5173` and it calls
localhost. When the router hands the PC a different IP, nothing needs editing —
the new address just works.

For that to be allowed by the browser, `config/cors.php` matches the three
RFC 1918 private ranges by pattern rather than listing fixed origins. It is not
a wildcard: public addresses are refused, so a website on the internet cannot
call this API from a staff member's browser. Set `ALLOW_LAN_ORIGINS=false` if
this is ever put behind a real domain.

### Setting up a new PC

Full walkthrough in **[SETUP_GUIDE.md](SETUP_GUIDE.md)**. The three things that
trip people up:

- **Add `C:\xampp\php` to the Windows PATH.** XAMPP does not do it, and nothing
  works without it. Open a *new* terminal afterwards — PATH changes don't reach
  terminals that are already running.
- **Install XAMPP before Composer**, because Composer's installer asks where
  PHP is.
- **Allow the Windows Firewall prompt for both `php.exe` and `node.exe`, on
  both Private *and* Public networks.** Dismiss it and other computers cannot
  connect.

Other computers need nothing installed. They open the address in a browser.

## Running on a lower-spec machine

The office PC is slower than the machine this was developed on, so the work
that can be moved off it has been.

**Already done, nothing to configure:**

- **Screens load on demand.** Every page used to be in one 500 KB bundle that
  had to be downloaded, parsed and compiled before anything appeared. Each is
  now its own chunk — the initial bundle is 323 KB and the rest arrives only
  when opened. Parsing JavaScript is CPU work, which is what an older machine
  has least of.
- **PDF and Excel are separate.** Choosing PDF no longer downloads ~400 KB of
  spreadsheet library it will not use. Neither is fetched until an export runs.
- **The dashboard is aggregated server-side.** It used to download every
  payroll record ever processed plus every employee and add the columns up in
  the browser. It is now one request of about 1 KB — measured at 82 KB → 1.2 KB
  on real data, and unlike the old version it does not grow with each pay
  period.
- **The payroll table paginates** at 50 rows. Totals above it still cover
  everything that matched the filter, not just the visible page.
- **Date filters use indexes.** `whereYear(...)` compiles to
  `YEAR(pay_period_end) = ?`, and wrapping a column in a function makes MySQL
  ignore any index on it. The reports and dashboard use plain comparisons and
  `BETWEEN` ranges instead, against a new index on `pay_period_end`.

**Optional, worth doing once on the machine that runs it:**

```bash
# PHP recompiles every file on every request without OPcache. On a Laravel app
# that is most of the response time. In C:\xampp\php\php.ini, uncomment:
#     zend_extension=opcache
#     opcache.enable=1
# then restart Apache/PHP.

cd backend
composer install --no-dev --optimize-autoloader   # skip test packages, generate a class map
php artisan config:cache                          # collapse config into one file
php artisan route:cache                           # compile the route table
```

Those three caches must be rebuilt after any code change, so they suit a
machine that only runs the system. On a machine you are editing code on, run
`php artisan optimize:clear` to drop them again — a stale route cache produces
authentication failures that look nothing like a caching problem.

Serving the built frontend instead of running the Vite dev server is also
markedly lighter: `pnpm build` once, copy `frontend/dist/*` into
`backend/public/`, and Laravel serves the app at the same address as the API
(see the fallback route in `routes/web.php`). `frontend/.env.production`
already points the build at a relative `/api`, so one build works from any
address with no CORS involved.

## Tests

```bash
cd backend && php artisan test     # 194 tests, in-memory SQLite
cd frontend && pnpm lint && pnpm build
```

The backend suite covers the payroll maths against hand-computed figures,
access enforcement on every endpoint, the limits that stop a sub administrator
escalating its own access, period locking, the audit trail, and the
profile/PIN/password-reset flows.

If authentication tests fail after a route change, the route cache is stale:

```bash
php artisan route:clear
```

## Deployment

**Backend** — set `APP_ENV=production`, `APP_DEBUG=false` and a real
`FRONTEND_URLS`. Change the admin password from the Settings page as soon as
you have signed in, since the seeded one is in the repository. Then:

```bash
php artisan config:cache && php artisan route:cache
```

Cached routes are stale until you re-run these, so clear them (`php artisan
route:clear`) whenever `routes/api.php` changes.

Add a cron entry so expired tokens get pruned:

```
* * * * * cd /path/to/backend && php artisan schedule:run >> /dev/null 2>&1
```

**Frontend** — `pnpm build`, deploy `dist/`, and set `VITE_API_URL` in the
host's environment **before** building; Vite bakes it in at build time.
