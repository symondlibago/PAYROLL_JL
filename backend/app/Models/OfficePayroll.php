<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class OfficePayroll extends Model
{
    use Auditable, HasFactory, SoftDeletes;

    public const STATUS_PENDING = 'Pending';
    public const STATUS_PROCESSING = 'Processing';
    public const STATUS_PAID = 'Paid';
    public const STATUS_RELEASED = 'Released';
    public const STATUS_ON_HOLD = 'On Hold';

    /** Must stay in sync with the enum on the office_payrolls table. */
    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_PROCESSING,
        self::STATUS_PAID,
        self::STATUS_RELEASED,
        self::STATUS_ON_HOLD,
    ];

    public const MODES_OF_PAYMENT = ['AUB', 'EAST WEST', 'Cash', 'Palawan'];

    /**
     * Explicitly enumerated rather than using $guarded, so a request can never
     * mass-assign a column that was not meant to be writable.
     */
    protected $fillable = [
        // Employee snapshot, captured at processing time
        'employee_id',
        'employee_name',
        'employee_group',
        'employee_code',
        'position',

        // Period
        'pay_period_start',
        'pay_period_end',
        'mode_of_payment',
        'status',
        'locked_at',

        // Rates
        'daily_rate',
        'hourly_rate',

        // Attendance
        'total_days_worked',
        'total_hours_worked',
        'total_late_minutes',

        // Holiday / rest day premiums
        'sunday_rest_day_days',
        'sunday_rest_day_hours',
        'special_day_days',
        'special_day_hours',
        'special_day_rest_day_days',
        'special_day_rest_day_hours',
        'regular_holiday_days',
        'regular_holiday_hours',
        'regular_holiday_rest_day_days',
        'regular_holiday_rest_day_hours',

        // Night differential
        'nd_ordinary_days',
        'nd_ordinary_hours',
        'nd_rest_special_days',
        'nd_rest_special_hours',
        'nd_regular_holiday_days',
        'nd_regular_holiday_hours',

        // Overtime
        'ot_regular_hours',
        'ot_rest_day_hours',
        'ot_special_day_hours',
        'ot_special_rest_day_hours',
        'ot_regular_holiday_hours',

        // Computed earnings
        'basic_salary',
        'holiday_pay',
        'night_diff_pay',
        'overtime_pay',
        'allowance_amount',
        'allowance_remarks',
        'ecola',
        'adjustment_1',
        'adjustment_2',
        'gross_pay',

        // Deductions
        'late_deduction',
        'sss_deduction',
        'philhealth_deduction',
        'pagibig_deduction',
        'proc_fee_deduction',
        'gbond_deduction',
        'uniform_deduction',
        'sss_loan_deduction',
        'pagibig_loan_deduction',
        'sss_calamity_loan_deduction',
        'pagibig_calamity_loan_deduction',
        'others_deduction',
        'others_deduction_remarks',
        'total_deductions',

        // Employer shares
        'sss_employer_share',
        'philhealth_employer_share',
        'pagibig_employer_share',

        'net_pay',
    ];

    protected $casts = [
        // Y-m-d rather than full ISO timestamps: these are calendar dates, and
        // the frontend round-trips them straight back into date inputs.
        'pay_period_start' => 'date:Y-m-d',
        'pay_period_end' => 'date:Y-m-d',
        'locked_at' => 'datetime',

        'employee_id' => 'integer',

        // --- EARNINGS ---
        'daily_rate' => 'decimal:2',
        'hourly_rate' => 'decimal:2',
        'basic_salary' => 'decimal:2',
        'holiday_pay' => 'decimal:2',
        'night_diff_pay' => 'decimal:2',
        'overtime_pay' => 'decimal:2',
        'allowance_amount' => 'decimal:2',
        'ecola' => 'decimal:2',
        'adjustment_1' => 'decimal:2',
        'adjustment_2' => 'decimal:2',
        'gross_pay' => 'decimal:2',
        'net_pay' => 'decimal:2',

        // --- DEDUCTIONS (Employee) ---
        'late_deduction' => 'decimal:2',
        'sss_deduction' => 'decimal:2',
        'philhealth_deduction' => 'decimal:2',
        'pagibig_deduction' => 'decimal:2',
        'proc_fee_deduction' => 'decimal:2',
        'gbond_deduction' => 'decimal:2',
        'uniform_deduction' => 'decimal:2',
        'sss_loan_deduction' => 'decimal:2',
        'pagibig_loan_deduction' => 'decimal:2',
        'sss_calamity_loan_deduction' => 'decimal:2',
        'pagibig_calamity_loan_deduction' => 'decimal:2',
        'others_deduction' => 'decimal:2',
        'total_deductions' => 'decimal:2',

        // --- EMPLOYER SHARES ---
        'sss_employer_share' => 'decimal:2',
        'philhealth_employer_share' => 'decimal:2',
        'pagibig_employer_share' => 'decimal:2',

        // --- DAYS & HOURS ---
        'total_days_worked' => 'decimal:2',
        'total_hours_worked' => 'decimal:2',
        'total_late_minutes' => 'decimal:2',
        'sunday_rest_day_days' => 'decimal:2',
        'sunday_rest_day_hours' => 'decimal:2',
        'special_day_days' => 'decimal:2',
        'special_day_hours' => 'decimal:2',
        'special_day_rest_day_days' => 'decimal:2',
        'special_day_rest_day_hours' => 'decimal:2',
        'regular_holiday_days' => 'decimal:2',
        'regular_holiday_hours' => 'decimal:2',
        'regular_holiday_rest_day_days' => 'decimal:2',
        'regular_holiday_rest_day_hours' => 'decimal:2',
        'nd_ordinary_days' => 'decimal:2',
        'nd_ordinary_hours' => 'decimal:2',
        'nd_rest_special_days' => 'decimal:2',
        'nd_rest_special_hours' => 'decimal:2',
        'nd_regular_holiday_days' => 'decimal:2',
        'nd_regular_holiday_hours' => 'decimal:2',
        'ot_regular_hours' => 'decimal:2',
        'ot_rest_day_hours' => 'decimal:2',
        'ot_special_day_hours' => 'decimal:2',
        'ot_special_rest_day_hours' => 'decimal:2',
        'ot_regular_holiday_hours' => 'decimal:2',
    ];

    public function auditLabel(): string
    {
        return $this->employee_name.' — '
            .$this->pay_period_start?->format('Y-m-d').' to '
            .$this->pay_period_end?->format('Y-m-d');
    }

    public function employee(): BelongsTo
    {
        // withTrashed: an archived employee must still resolve, or their
        // historical payslips would lose the name and government IDs on them.
        return $this->belongsTo(Employee::class)->withTrashed();
    }

    /**
     * A locked record is final: the API refuses to change or delete it.
     *
     * Set by closing the pay period it belongs to.
     */
    public function isLocked(): bool
    {
        return $this->locked_at !== null;
    }

    public function scopeLocked(Builder $query): Builder
    {
        return $query->whereNotNull('locked_at');
    }

    public function scopeUnlocked(Builder $query): Builder
    {
        return $query->whereNull('locked_at');
    }

    public function scopeStatus(Builder $query, ?string $status): Builder
    {
        return $status ? $query->where('status', $status) : $query;
    }

    /**
     * Restrict to payrolls whose pay period falls inside the given bounds.
     */
    public function scopePeriodBetween(Builder $query, ?string $from, ?string $to): Builder
    {
        if ($from) {
            $query->where('pay_period_start', '>=', $from);
        }

        if ($to) {
            $query->where('pay_period_end', '<=', $to);
        }

        return $query;
    }

    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        if (! $term) {
            return $query;
        }

        $like = '%'.$term.'%';

        return $query->where(function (Builder $inner) use ($like): void {
            $inner->where('employee_name', 'like', $like)
                ->orWhere('employee_code', 'like', $like);
        });
    }
}
