<?php

namespace Tests\Unit;

use App\Services\PayrollCalculator;
use PHPUnit\Framework\TestCase;

/**
 * The payroll form shows a live gross/net preview as the operator types, which
 * means the premium multipliers exist in two languages: PHP (authoritative,
 * used to store the record) and JavaScript (used for the preview).
 *
 * If those two drift, the operator approves one figure and the system saves a
 * different one. This test fails the build when they disagree.
 */
class PayrollRateParityTest extends TestCase
{
    private const FRONTEND_RATES_FILE = __DIR__.'/../../../frontend/src/lib/payrollRates.js';

    public function test_frontend_preview_rates_match_the_backend(): void
    {
        $path = self::FRONTEND_RATES_FILE;

        if (! is_file($path)) {
            $this->markTestSkipped(
                'Frontend rate table not found — skipping parity check. '
                .'Expected at '.realpath(dirname($path)).DIRECTORY_SEPARATOR.basename($path)
            );
        }

        $source = (string) file_get_contents($path);
        $frontendRates = $this->parseRates($source);

        $this->assertNotEmpty(
            $frontendRates,
            'Could not parse any rates out of payrollRates.js — has its format changed?'
        );

        foreach (PayrollCalculator::rateTable() as $name => $backendValue) {
            $this->assertArrayHasKey(
                $name,
                $frontendRates,
                "The frontend rate table is missing {$name}, so the payroll preview "
                ."cannot reproduce what the backend will compute."
            );

            $this->assertEquals(
                $backendValue,
                $frontendRates[$name],
                "Rate {$name} is {$backendValue} in PayrollCalculator but "
                ."{$frontendRates[$name]} in payrollRates.js."
            );
        }
    }

    /**
     * Pull `KEY: 1.23` pairs out of the exported object literal.
     *
     * @return array<string, float>
     */
    private function parseRates(string $source): array
    {
        preg_match_all('/^\s*([A-Z][A-Z0-9_]*)\s*:\s*(-?\d+(?:\.\d+)?)\s*,?\s*$/m', $source, $matches, PREG_SET_ORDER);

        $rates = [];

        foreach ($matches as $match) {
            $rates[$match[1]] = (float) $match[2];
        }

        return $rates;
    }
}
