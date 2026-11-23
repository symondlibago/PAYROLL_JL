# Payroll System — Backend

Laravel 10 REST API serving the React SPA in `../frontend`. Token auth via
Sanctum, MySQL for storage.

Setup, the endpoint table and the payroll multipliers are in the
[root README](../README.md).

```bash
composer install
php artisan migrate
php artisan db:seed            # creates the first admin from .env
php artisan serve --port=8000
php artisan test               # 85 tests, in-memory SQLite
```

## Layout

```
app/
├── Services/PayrollCalculator.php   All payroll maths. Single source of truth.
├── Http/
│   ├── Controllers/                 Auth, Profile, Employee, OfficePayroll
│   ├── Requests/                    One FormRequest per write endpoint
│   └── Middleware/RoleMiddleware.php  `role:admin` route guard
└── Models/                          User, Employee, OfficePayroll
```

## Things worth knowing

- **Nothing monetary is accepted from a client.** Controllers take attendance
  and deduction *inputs*, run them through `PayrollCalculator`, and write the
  result. `gross_pay`, `net_pay` and the rest are overwritten on every save.
- **Editing a payroll uses the rate stored on the record**, not the employee's
  current rate — a later raise must not retroactively reprice a period that was
  already processed.
- **An employee with payroll history cannot be deleted.** The `office_payrolls`
  foreign key cascades, so deleting one would erase their payslip history.
- **Routes are cached in production.** `php artisan route:clear` after any
  change to `routes/api.php`, or the old routing stays live.
- **`Model::preventSilentlyDiscardingAttributes` is on outside production**, so
  writing an attribute missing from a model's `$fillable` throws instead of
  silently saving nothing.

## Roles

`admin` writes, `staff` reads. Enforced by the `role` middleware in
`routes/api.php`, not by the frontend.
