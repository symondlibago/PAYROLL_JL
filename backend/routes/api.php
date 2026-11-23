<?php

use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DeductionSettingController;
use App\Http\Controllers\EmployeeController;
use App\Http\Controllers\OfficePayrollController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\PayrollPeriodController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
|
| Every route that touches employee or payroll data needs a valid Sanctum
| token, an account that has not been deactivated, and the specific ability
| that route is gated on.
|
| Abilities are declared once in App\Support\Permissions and granted per
| account on the Users & Access page, so "which pages can this person open"
| is answered here and nowhere else. The browser hides navigation it has no
| ability for, but that is only tidiness — this file is what enforces it.
|
| Reading and changing are separate abilities throughout: `<area>.view` opens
| the page, `<area>.manage` lets it be changed.
|
*/

// --- Public ---------------------------------------------------------------

// Throttled to 5 attempts per minute per IP + identifier. See RouteServiceProvider.
Route::middleware('throttle:login')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);

    // Password recovery — unauthenticated and keyed on an email address, so it
    // shares the sign-in throttle.
    Route::post('/forgot-password', [PasswordResetController::class, 'sendLink']);
    Route::post('/reset-password', [PasswordResetController::class, 'reset']);
});

// Second step for accounts with a PIN. No token exists until this passes.
// Its own throttle bucket, keyed on the challenge rather than on an email
// address it never sends.
Route::post('/login/pin', [AuthController::class, 'verifyPin'])->middleware('throttle:pin');

// --- Authenticated --------------------------------------------------------

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    // Session
    Route::get('/user', [AuthController::class, 'user']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/logout-all', [AuthController::class, 'logoutAll']);

    // Account settings. No ability required and no id in the URL: these are
    // always the signed-in user's own details, so they can never be pointed at
    // somebody else's account, and everyone may change their own.
    Route::get('/profile', [ProfileController::class, 'show']);
    Route::match(['put', 'patch'], '/profile', [ProfileController::class, 'update']);
    Route::put('/profile/password', [ProfileController::class, 'updatePassword']);
    Route::put('/profile/pin', [ProfileController::class, 'updatePin']);
    Route::delete('/profile/pin', [ProfileController::class, 'destroyPin']);

    // --- Dashboard ---
    // Gated on `dashboard.view` only. The figures it returns are split by
    // area, and the controller leaves out whichever half the account has no
    // ability for, so this cannot be used to read payroll without payroll.view.
    Route::get('dashboard', [DashboardController::class, 'index'])
        ->middleware('permission:dashboard.view');

    // --- Employees ---
    Route::middleware('permission:employees.view')->group(function () {
        Route::get('employees', [EmployeeController::class, 'index']);
        Route::get('employees/{employee}', [EmployeeController::class, 'show']);
    });

    Route::middleware('permission:employees.manage')->group(function () {
        Route::post('employees', [EmployeeController::class, 'store']);
        Route::match(['put', 'patch'], 'employees/{employee}', [EmployeeController::class, 'update']);
        // Archives rather than erases: the record and its payroll history stay.
        Route::delete('employees/{employee}', [EmployeeController::class, 'destroy']);
        Route::post('employees/{employee}/restore', [EmployeeController::class, 'restore']);
    });

    // --- Office payroll ---
    Route::middleware('permission:payroll.view')->group(function () {
        Route::get('office-payrolls', [OfficePayrollController::class, 'index']);
        Route::get('office-payrolls/deduction-defaults', [OfficePayrollController::class, 'deductionDefaults']);
        Route::get('office-payrolls/{office_payroll}', [OfficePayrollController::class, 'show']);

        Route::get('payroll-periods', [PayrollPeriodController::class, 'index']);
    });

    Route::middleware('permission:payroll.manage')->group(function () {
        Route::post('office-payrolls', [OfficePayrollController::class, 'store']);
        Route::match(['put', 'patch'], 'office-payrolls/{office_payroll}', [OfficePayrollController::class, 'update']);
        Route::patch('office-payrolls/{office_payroll}/status', [OfficePayrollController::class, 'updateStatus']);
        Route::delete('office-payrolls/{office_payroll}', [OfficePayrollController::class, 'destroy']);
    });

    // Closing a period locks every payroll record in it. Reopening is possible
    // but audited, so edits to closed books always leave a trace. Deliberately
    // its own ability: processing payroll and signing the books off are
    // different jobs, and in a small office rarely the same person.
    Route::middleware('permission:payroll.close')->group(function () {
        Route::post('payroll-periods/close', [PayrollPeriodController::class, 'close']);
        Route::post('payroll-periods/reopen', [PayrollPeriodController::class, 'reopen']);
    });

    // --- Deduction settings ---
    // The standing amounts every payroll is pre-filled with.
    Route::get('deduction-settings', [DeductionSettingController::class, 'index'])
        ->middleware('permission:deductions.view');

    Route::put('deduction-settings', [DeductionSettingController::class, 'update'])
        ->middleware('permission:deductions.manage');

    // --- Reports ---
    // Aggregated across pay periods, so they are their own area rather than
    // part of payroll: they expose a whole year of figures for every employee
    // at once, which is a wider view than the payroll page gives.
    Route::middleware('permission:reports.view')->prefix('reports')->group(function () {
        Route::get('options', [ReportController::class, 'options']);
        Route::get('thirteenth-month', [ReportController::class, 'thirteenthMonth']);
        Route::get('deductions', [ReportController::class, 'deductions']);
        Route::get('deductions/{employee}', [ReportController::class, 'employeeDeductions']);
        Route::get('client-summary', [ReportController::class, 'clientSummary']);
    });

    // --- Users and access ---
    // `users.manage` is what makes a sub administrator possible. The form
    // requests and UserController between them stop it being used to grant
    // more access than the grantor holds.
    Route::get('users', [UserController::class, 'index'])
        ->middleware('permission:users.view');

    Route::middleware('permission:users.manage')->group(function () {
        // Replaces the old public /register endpoint, which accepted a `role`
        // field and so let anyone make themselves an administrator.
        Route::post('users', [UserController::class, 'store']);
        Route::match(['put', 'patch'], 'users/{user}', [UserController::class, 'update']);
        // Accounts are deactivated, never deleted — deleting one would orphan
        // its entries in the audit trail.
        Route::patch('users/{user}/status', [UserController::class, 'updateStatus']);
    });

    // --- Audit trail ---
    // Read only, and the model itself refuses to be modified or deleted.
    Route::middleware('permission:audit.view')->group(function () {
        Route::get('audit-logs', [AuditLogController::class, 'index']);
        Route::get('audit-logs/filters', [AuditLogController::class, 'filters']);
    });
});

/*
|--------------------------------------------------------------------------
| Unknown API paths
|--------------------------------------------------------------------------
|
| Must stay last: it matches anything the routes above did not.
|
| It exists because routes/web.php ends with a fallback that serves the React
| app, and Laravel's fallback is registered for GET only. Without this, a POST
| to a path that does not exist would match that fallback's URI but not its
| method and come back 405 Method Not Allowed — which reads as "this endpoint
| exists, you used the wrong verb" about an endpoint that does not exist.
|
| Deliberately outside the auth group: whether a path exists is not a secret,
| and answering 401 first would make a typo look like a session problem.
|
*/
Route::any('{any}', function () {
    return response()->json([
        'success' => false,
        'message' => 'No such endpoint.',
    ], 404);
})->where('any', '.*');
