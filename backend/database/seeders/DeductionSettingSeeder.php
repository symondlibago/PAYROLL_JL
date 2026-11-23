<?php

namespace Database\Seeders;

use App\Models\DeductionSetting;
use App\Services\PayrollCalculator;
use Illuminate\Database\Seeder;

/**
 * Creates one row per deduction the payroll form already supports.
 *
 * Amounts start at 0 and apply_to_all starts off, so seeding changes nothing
 * about how payroll is computed until somebody fills the page in. The only
 * values carried over are the employer-share multipliers that used to be
 * hardcoded in PayrollCalculator, so behaviour is identical on day one.
 *
 * Idempotent: re-running updates the labels and grouping but never overwrites
 * an amount or a tick somebody has set.
 */
class DeductionSettingSeeder extends Seeder
{
    /**
     * @var array<int, array<string, mixed>>
     */
    private const SETTINGS = [
        [
            'key' => 'sss_deduction',
            'label' => 'SSS',
            'group' => DeductionSetting::GROUP_GOVERNMENT,
            'description' => 'Social Security System employee contribution.',
            'employer_multiplier' => PayrollCalculator::EMPLOYER_SHARE_SSS,
            'employer_share_column' => 'sss_employer_share',
            'sort_order' => 10,
        ],
        [
            'key' => 'philhealth_deduction',
            'label' => 'PhilHealth',
            'group' => DeductionSetting::GROUP_GOVERNMENT,
            'description' => 'PhilHealth premium, employee share.',
            'employer_multiplier' => PayrollCalculator::EMPLOYER_SHARE_PHILHEALTH,
            'employer_share_column' => 'philhealth_employer_share',
            'sort_order' => 20,
        ],
        [
            'key' => 'pagibig_deduction',
            'label' => 'Pag-IBIG',
            'group' => DeductionSetting::GROUP_GOVERNMENT,
            'description' => 'Pag-IBIG Fund employee contribution.',
            'employer_multiplier' => PayrollCalculator::EMPLOYER_SHARE_PAGIBIG,
            'employer_share_column' => 'pagibig_employer_share',
            'sort_order' => 30,
        ],
        [
            'key' => 'sss_loan_deduction',
            'label' => 'SSS Loan',
            'group' => DeductionSetting::GROUP_LOAN,
            'sort_order' => 40,
        ],
        [
            'key' => 'pagibig_loan_deduction',
            'label' => 'Pag-IBIG Loan',
            'group' => DeductionSetting::GROUP_LOAN,
            'sort_order' => 50,
        ],
        [
            'key' => 'sss_calamity_loan_deduction',
            'label' => 'SSS Calamity Loan',
            'group' => DeductionSetting::GROUP_LOAN,
            'sort_order' => 60,
        ],
        [
            'key' => 'pagibig_calamity_loan_deduction',
            'label' => 'Pag-IBIG Calamity Loan',
            'group' => DeductionSetting::GROUP_LOAN,
            'sort_order' => 70,
        ],
        [
            'key' => 'gbond_deduction',
            'label' => 'G-Bond',
            'group' => DeductionSetting::GROUP_OTHER,
            'sort_order' => 80,
        ],
        [
            'key' => 'proc_fee_deduction',
            'label' => 'Processing Fee',
            'group' => DeductionSetting::GROUP_OTHER,
            'sort_order' => 90,
        ],
        [
            'key' => 'uniform_deduction',
            'label' => 'Uniform',
            'group' => DeductionSetting::GROUP_OTHER,
            'sort_order' => 100,
        ],
        [
            'key' => 'others_deduction',
            'label' => 'Other Deductions',
            'group' => DeductionSetting::GROUP_OTHER,
            'description' => 'Catch-all line; usually entered per employee.',
            'sort_order' => 110,
        ],
    ];

    public function run(): void
    {
        foreach (self::SETTINGS as $setting) {
            DeductionSetting::updateOrCreate(
                ['key' => $setting['key']],
                [
                    // Descriptive fields are kept current on every run...
                    'label' => $setting['label'],
                    'group' => $setting['group'],
                    'description' => $setting['description'] ?? null,
                    'employer_multiplier' => $setting['employer_multiplier'] ?? null,
                    'employer_share_column' => $setting['employer_share_column'] ?? null,
                    'sort_order' => $setting['sort_order'],
                ],
            );
        }

        // ...while amount, apply_to_all and is_active are left exactly as they
        // are, because those belong to whoever maintains the page.
        $this->command->info('Deduction settings are up to date ('.count(self::SETTINGS).' benefits).');
    }
}
