<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\OfficePayroll;
use App\Models\User;
use App\Services\PayrollCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Closing a pay period, which is what replaced the pay-run workflow.
 */
class PayrollPeriodTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->admin()->create();
    }

    private function payrollFor(string $start, string $end): OfficePayroll
    {
        $employee = Employee::factory()->withRate(800)->create();

        $computed = (new PayrollCalculator())->compute(
            (float) $employee->rate,
            (float) $employee->hourly_rate,
            ['total_days_worked' => 10],
        );

        return OfficePayroll::create(array_merge($computed, [
            'employee_id' => $employee->id,
            'employee_name' => $employee->name,
            'position' => $employee->position,
            'pay_period_start' => $start,
            'pay_period_end' => $end,
        ]));
    }

    /* --- Access control -------------------------------------------------- */

    public function test_closing_a_period_requires_authentication(): void
    {
        $this->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertUnauthorized();
    }

    public function test_staff_cannot_close_a_period(): void
    {
        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertForbidden();
    }

    /* --- Listing ---------------------------------------------------------- */

    public function test_periods_are_listed_with_their_totals(): void
    {
        $this->payrollFor('2026-10-01', '2026-10-15');
        $this->payrollFor('2026-10-01', '2026-10-15');
        $this->payrollFor('2026-10-16', '2026-10-31');

        $response = $this->actingAs($this->admin(), 'sanctum')
            ->getJson('/api/payroll-periods')
            ->assertOk();

        $periods = $response->json('data');

        $this->assertCount(2, $periods);
        // Newest first.
        $this->assertSame('2026-10-16', $periods[0]['pay_period_start']);
        $this->assertSame(2, $periods[1]['employee_count']);
        // assertEquals, not assertSame: a whole-peso total serialises to JSON
        // as 16000 rather than 16000.0.
        $this->assertEquals(16000, $periods[1]['net_total']);
        $this->assertFalse($periods[1]['is_closed']);
    }

    /* --- Closing ---------------------------------------------------------- */

    public function test_closing_a_period_locks_every_record_in_it(): void
    {
        $inside = $this->payrollFor('2026-10-01', '2026-10-15');
        $outside = $this->payrollFor('2026-11-01', '2026-11-15');

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk()
            ->assertJson(['success' => true]);

        $this->assertNotNull($inside->fresh()->locked_at);
        // A period outside the range is untouched.
        $this->assertNull($outside->fresh()->locked_at);
    }

    public function test_a_closed_record_cannot_be_edited_restatused_or_deleted(): void
    {
        $payroll = $this->payrollFor('2026-10-01', '2026-10-15');
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        // 423 Locked on all three write paths.
        $this->actingAs($admin, 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", ['total_days_worked' => 30])
            ->assertStatus(423);

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/office-payrolls/{$payroll->id}/status", ['status' => 'Paid'])
            ->assertStatus(423);

        $this->actingAs($admin, 'sanctum')
            ->deleteJson("/api/office-payrolls/{$payroll->id}")
            ->assertStatus(423);

        $this->assertSame('8000.00', (string) $payroll->fresh()->net_pay);
    }

    public function test_closing_an_empty_period_is_refused(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2030-01-01', 'to' => '2030-01-15'])
            ->assertStatus(422);
    }

    public function test_closing_an_already_closed_period_is_refused(): void
    {
        $this->payrollFor('2026-10-01', '2026-10-15');
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertStatus(422);
    }

    public function test_a_period_reports_as_closed_once_locked(): void
    {
        $this->payrollFor('2026-10-01', '2026-10-15');
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/payroll-periods')->assertOk();

        $this->assertTrue($response->json('data.0.is_closed'));
    }

    /* --- Reopening --------------------------------------------------------- */

    public function test_an_admin_can_reopen_a_closed_period(): void
    {
        $payroll = $this->payrollFor('2026-10-01', '2026-10-15');
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/reopen', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $this->assertNull($payroll->fresh()->locked_at);

        // Editable again.
        $this->actingAs($admin, 'sanctum')
            ->putJson("/api/office-payrolls/{$payroll->id}", ['total_days_worked' => 5])
            ->assertOk();
    }

    public function test_staff_cannot_reopen_a_period(): void
    {
        $this->payrollFor('2026-10-01', '2026-10-15');

        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->postJson('/api/payroll-periods/reopen', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertForbidden();
    }

    public function test_closing_and_reopening_are_both_audited(): void
    {
        $payroll = $this->payrollFor('2026-10-01', '2026-10-15');
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/payroll-periods/reopen', ['from' => '2026-10-01', 'to' => '2026-10-15'])
            ->assertOk();

        // Reopening closed books must always leave a trace naming who did it.
        $lockChanges = $payroll->auditLogs()
            ->get()
            ->filter(fn ($log) => array_key_exists('locked_at', $log->new_values ?? []));

        $this->assertCount(2, $lockChanges);
    }

    public function test_a_period_must_not_end_before_it_starts(): void
    {
        $this->actingAs($this->admin(), 'sanctum')
            ->postJson('/api/payroll-periods/close', ['from' => '2026-10-15', 'to' => '2026-10-01'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('to');
    }
}
