<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateDeductionSettingsRequest;
use App\Models\DeductionSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * The standing deduction amounts used to pre-fill payroll.
 *
 * Reading is open to any authenticated user (the payroll form needs the
 * defaults); changing them is admin-only, and every change is audited.
 */
class DeductionSettingController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => DeductionSetting::query()->ordered()->get(),
        ]);
    }

    /**
     * The subset the payroll form needs: column => amount, for every benefit
     * ticked "apply to all".
     */
    public function defaults(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => DeductionSetting::defaultsForPayroll(),
        ]);
    }

    /**
     * Save the whole page in one transaction.
     */
    public function update(UpdateDeductionSettingsRequest $request): JsonResponse
    {
        $rows = $request->validated('settings');

        DB::transaction(function () use ($rows): void {
            // Keyed lookup so the loop is one query, not one per row.
            $settings = DeductionSetting::query()
                ->whereIn('key', array_column($rows, 'key'))
                ->get()
                ->keyBy('key');

            foreach ($rows as $row) {
                $setting = $settings->get($row['key']);

                if (! $setting) {
                    continue;
                }

                // employer_multiplier is only meaningful for benefits that have
                // an employer counterpart column; ignore it for the rest.
                $changes = [
                    'amount' => $row['amount'],
                    'apply_to_all' => $row['apply_to_all'],
                    'is_active' => $row['is_active'],
                ];

                if ($setting->employer_share_column) {
                    $changes['employer_multiplier'] = $row['employer_multiplier'] ?? null;
                }

                // Saved one model at a time rather than with a mass update, so
                // the Auditable trait records a before/after for each change.
                $setting->update($changes);
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Deduction settings saved.',
            'data' => DeductionSetting::query()->ordered()->get(),
        ]);
    }
}
