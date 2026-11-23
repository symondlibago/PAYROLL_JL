<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use App\Services\PayrollCalculator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Employee extends Model
{
    use Auditable, HasFactory, SoftDeletes;

    public const STATUS_OFFICE = 'Office';
    public const STATUS_SITE = 'Site';

    public const STATUSES = [self::STATUS_OFFICE, self::STATUS_SITE];

    /**
     * Columns the payroll screen needs in order to decorate a payroll row.
     * Kept narrow so payroll queries never select full employee PII rows.
     */
    public const PAYROLL_CONTEXT_COLUMNS = [
        'id',
        'id_number',
        'name',
        'position',
        'client_name',
        'department_location',
        'bank_type',
        'bank_account_number',
        'sss',
        'philhealth',
        'pagibig',
        'tin',
    ];

    protected $fillable = [
        'id_number',
        'name',
        'position',
        'age',
        'birthday',
        'phone_number',
        'address',
        'group',
        'date_started',
        'year_started',
        'status',
        'rate',
        'monthly_rate',
        'hourly_rate',
        'sss',
        'philhealth',
        'pagibig',
        'tin',
        'client_name',
        'department_location',
        'bank_account_number',
        'bank_type',
    ];

    protected $casts = [
        'birthday' => 'date:Y-m-d',
        'date_started' => 'date:Y-m-d',
        'age' => 'integer',
        'year_started' => 'integer',
        'rate' => 'decimal:2',
        'monthly_rate' => 'decimal:2',
        'hourly_rate' => 'decimal:2',
    ];

    /**
     * Keep the hourly rate derived from the daily rate automatically, so it can
     * never drift out of sync no matter which code path writes the record.
     */
    protected static function booted(): void
    {
        static::saving(function (self $employee): void {
            if ($employee->isDirty('rate') || is_null($employee->hourly_rate)) {
                $employee->hourly_rate = PayrollCalculator::hourlyRateFromDaily(
                    (float) $employee->rate
                );
            }
        });
    }

    public function auditLabel(): string
    {
        return trim($this->name.($this->id_number ? ' ('.$this->id_number.')' : ''));
    }

    public function officePayrolls(): HasMany
    {
        return $this->hasMany(OfficePayroll::class);
    }

    public function scopeStatus(Builder $query, ?string $status): Builder
    {
        return $status ? $query->where('status', $status) : $query;
    }

    public function scopeOffice(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_OFFICE);
    }

    /**
     * Free-text search across the fields the UI searches on.
     */
    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        if (! $term) {
            return $query;
        }

        $like = '%'.$term.'%';

        return $query->where(function (Builder $inner) use ($like): void {
            $inner->where('name', 'like', $like)
                ->orWhere('id_number', 'like', $like)
                ->orWhere('position', 'like', $like);
        });
    }
}
