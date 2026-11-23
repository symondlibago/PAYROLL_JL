<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Employee;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use RuntimeException;
use Tests\TestCase;

class AuditTrailTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->admin()->create(['name' => 'Admin One']);
    }

    public function test_creating_an_employee_is_recorded(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
            ])
            ->assertCreated();

        $log = AuditLog::where('auditable_type', Employee::class)->latest('id')->first();

        $this->assertNotNull($log);
        $this->assertSame(AuditLog::EVENT_CREATED, $log->event);
        $this->assertSame($admin->id, $log->user_id);
        $this->assertSame('Admin One', $log->user_name);
        $this->assertSame('admin', $log->user_role);
        $this->assertStringContainsString('Juan Dela Cruz', $log->description);
    }

    public function test_an_update_records_only_what_changed(): void
    {
        $employee = Employee::factory()->create(['position' => 'Clerk', 'name' => 'Juan Dela Cruz']);

        $this->actingAs($this->admin(), 'sanctum')
            ->putJson("/api/employees/{$employee->id}", ['position' => 'Senior Clerk'])
            ->assertOk();

        $log = AuditLog::where('event', AuditLog::EVENT_UPDATED)->latest('id')->firstOrFail();

        $this->assertSame('Clerk', $log->old_values['position']);
        $this->assertSame('Senior Clerk', $log->new_values['position']);

        // An update that touched one field should not produce a full-row diff.
        $this->assertArrayNotHasKey('name', $log->new_values);
    }

    public function test_archiving_is_recorded_as_a_delete(): void
    {
        $employee = Employee::factory()->create();

        $this->actingAs($this->admin(), 'sanctum')
            ->deleteJson("/api/employees/{$employee->id}")
            ->assertOk();

        $this->assertDatabaseHas('audit_logs', [
            'auditable_type' => Employee::class,
            'auditable_id' => $employee->id,
            'event' => AuditLog::EVENT_DELETED,
        ]);
    }

    public function test_credentials_are_never_written_to_the_log(): void
    {
        $user = User::factory()->admin()->create(['password' => 'correct-horse-9']);

        $this->actingAs($user, 'sanctum')
            ->putJson('/api/profile/password', [
                'current_password' => 'correct-horse-9',
                'password' => 'brand-new-secret-77',
                'password_confirmation' => 'brand-new-secret-77',
            ])
            ->assertOk();

        $log = AuditLog::where('auditable_type', User::class)
            ->where('event', AuditLog::EVENT_UPDATED)
            ->latest('id')
            ->firstOrFail();

        // The change IS recorded — "who changed their password and when" is
        // exactly what an audit trail is for — but the value is replaced with a
        // marker rather than dropped, so the event is not invisible.
        $this->assertSame('[redacted]', $log->new_values['password']);
        $this->assertSame('[redacted]', $log->old_values['password']);

        // Neither the new password nor the old hash appears anywhere.
        $serialised = json_encode($log->toArray());
        $this->assertStringNotContainsString('brand-new-secret-77', $serialised);
        $this->assertStringNotContainsString('$2y$', $serialised);
    }

    public function test_an_audit_entry_cannot_be_modified(): void
    {
        $employee = Employee::factory()->create();
        $log = AuditLog::where('auditable_id', $employee->id)->firstOrFail();

        $this->expectException(RuntimeException::class);
        $log->update(['description' => 'tampered']);
    }

    public function test_an_audit_entry_cannot_be_deleted(): void
    {
        $employee = Employee::factory()->create();
        $log = AuditLog::where('auditable_id', $employee->id)->firstOrFail();

        $this->expectException(RuntimeException::class);
        $log->delete();
    }

    public function test_the_audit_log_is_admin_only(): void
    {
        $this->getJson('/api/audit-logs')->assertUnauthorized();

        $this->actingAs(User::factory()->staff()->create(), 'sanctum')
            ->getJson('/api/audit-logs')
            ->assertForbidden();
    }

    public function test_an_admin_can_read_and_filter_the_audit_log(): void
    {
        $admin = $this->admin();
        Employee::factory()->count(3)->create();

        $response = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/audit-logs?type=Employee&event=created')
            ->assertOk()
            ->assertJsonStructure(['data', 'meta' => ['current_page', 'last_page', 'per_page', 'total']]);

        $this->assertSame(3, $response->json('meta.total'));
    }

    public function test_the_actor_name_survives_the_account_being_deleted(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/employees', [
                'name' => 'Juan Dela Cruz',
                'position' => 'Accountant',
                'status' => 'Office',
                'rate' => 800,
            ])
            ->assertCreated();

        $admin->delete();

        $log = AuditLog::where('auditable_type', Employee::class)->latest('id')->firstOrFail();

        $this->assertNull($log->fresh()->user_id);      // FK nulled
        $this->assertSame('Admin One', $log->user_name); // snapshot kept
    }
}
