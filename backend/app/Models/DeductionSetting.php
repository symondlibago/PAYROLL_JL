<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * A standing deduction default.
 *
 * See the migration for why these are defaults rather than rate history.
 */
class DeductionSetting extends Model
{
    use Auditable, HasFactory;

    public const GROUP_GOVERNMENT = 'government';
    public const GROUP_LOAN = 'loan';
    public const GROUP_OTHER = 'other';

    public const GROUPS = [self::GROUP_GOVERNMENT, self::GROUP_LOAN, self::GROUP_OTHER];

    protected $fillable = [
        'key',
        'label',
        'group',
        'description',
        'amount',
        'apply_to_all',
        'is_active',
        'employer_multiplier',
        'employer_share_column',
        'sort_order',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'apply_to_all' => 'boolean',
        'is_active' => 'boolean',
        'employer_multiplier' => 'decimal:3',
        'sort_order' => 'integer',
    ];

    public function auditLabel(): string
    {
        return $this->label;
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('sort_order')->orderBy('label');
    }

    /**
     * The payroll columns to pre-fill when processing, keyed by column name.
     *
     * Only benefits that are active, flagged apply_to_all and have a non-zero
     * amount contribute — an inactive or unticked benefit leaves its field
     * blank for the operator to fill in per employee.
     *
     * @return array<string, float>
     */
    public static function defaultsForPayroll(): array
    {
        return static::query()
            ->active()
            ->where('apply_to_all', true)
            ->where('amount', '>', 0)
            ->ordered()
            ->get()
            ->mapWithKeys(fn (self $setting) => [$setting->key => (float) $setting->amount])
            ->all();
    }

    /**
     * Employer-share multipliers, keyed by the employee-share column.
     *
     * Replaces the multipliers that used to be hardcoded in PayrollCalculator.
     *
     * @return array<string, array{column: string, multiplier: float}>
     */
    public static function employerShareRules(): array
    {
        return static::query()
            ->active()
            ->whereNotNull('employer_multiplier')
            ->whereNotNull('employer_share_column')
            ->get()
            ->mapWithKeys(fn (self $setting) => [
                $setting->key => [
                    'column' => $setting->employer_share_column,
                    'multiplier' => (float) $setting->employer_multiplier,
                ],
            ])
            ->all();
    }
}
