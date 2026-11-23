<?php

namespace App\Models\Concerns;

use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Support\Facades\Auth;

/**
 * Records every create, update and delete on the model into audit_logs.
 *
 * A model opts in by using this trait and (optionally) declaring:
 *
 *   protected array $auditExclude = ['some_noisy_column'];
 *   public function auditLabel(): string { return $this->name; }
 *
 * Only attributes that actually changed are stored, so an update that touches
 * one field does not produce a 60-column diff.
 */
trait Auditable
{
    /** Columns dropped entirely — pure noise. */
    private const GLOBAL_EXCLUDE = ['created_at', 'updated_at'];

    /**
     * Columns whose VALUE must never reach the log.
     *
     * These are still reported as having changed — "who changed their password
     * and when" is exactly the kind of thing an audit trail exists to answer —
     * but the value is replaced with a marker.
     */
    private const REDACTED = ['password', 'pin', 'remember_token'];

    private const REDACTION = '[redacted]';

    public static function bootAuditable(): void
    {
        static::created(function (Model $model): void {
            $model->writeAuditLog(AuditLog::EVENT_CREATED, [], $model->auditableAttributes());
        });

        static::updated(function (Model $model): void {
            $changed = $model->auditableChanges();

            // An update that changed nothing auditable is not worth an entry.
            if ($changed['new'] === []) {
                return;
            }

            $model->writeAuditLog(AuditLog::EVENT_UPDATED, $changed['old'], $changed['new']);
        });

        // `deleting`, not `deleted`: the entry has to be written while the row
        // still exists. Deleting a User otherwise violates the audit_logs
        // foreign key, because the log is written after the user is gone.
        static::deleting(function (Model $model): void {
            $event = method_exists($model, 'isForceDeleting') && $model->isForceDeleting()
                ? AuditLog::EVENT_FORCE_DELETED
                : AuditLog::EVENT_DELETED;

            $model->writeAuditLog($event, $model->auditableAttributes(), []);
        });

        if (method_exists(static::class, 'restored')) {
            static::restored(function (Model $model): void {
                $model->writeAuditLog(AuditLog::EVENT_RESTORED, [], $model->auditableAttributes());
            });
        }
    }

    public function auditLogs(): MorphMany
    {
        return $this->morphMany(AuditLog::class, 'auditable')->latest('created_at');
    }

    /**
     * A human-readable name for this record, shown in the audit list.
     * Models override this; the default falls back to the primary key.
     */
    public function auditLabel(): string
    {
        return class_basename($this).' #'.$this->getKey();
    }

    /**
     * @return array<int, string>
     */
    private function auditDropped(): array
    {
        return array_merge(
            self::GLOBAL_EXCLUDE,
            property_exists($this, 'auditExclude') ? $this->auditExclude : [],
        );
    }

    /**
     * Replace the value of any sensitive column with a marker.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function redact(array $values): array
    {
        foreach (self::REDACTED as $key) {
            if (array_key_exists($key, $values)) {
                $values[$key] = self::REDACTION;
            }
        }

        return $values;
    }

    /**
     * The model's current attributes, minus noise, with secrets redacted.
     *
     * @return array<string, mixed>
     */
    private function auditableAttributes(): array
    {
        return $this->redact(
            array_diff_key($this->getAttributes(), array_flip($this->auditDropped()))
        );
    }

    /**
     * Before/after for just the attributes that changed on this save.
     *
     * @return array{old: array<string, mixed>, new: array<string, mixed>}
     */
    private function auditableChanges(): array
    {
        $dropped = array_flip($this->auditDropped());
        $new = array_diff_key($this->getChanges(), $dropped);

        $old = [];
        foreach (array_keys($new) as $key) {
            $old[$key] = $this->getOriginal($key);
        }

        return [
            'old' => $this->redact($old),
            'new' => $this->redact($new),
        ];
    }

    /**
     * @param  array<string, mixed>  $old
     * @param  array<string, mixed>  $new
     */
    private function writeAuditLog(string $event, array $old, array $new): void
    {
        $user = Auth::user();
        $request = request();

        AuditLog::create([
            // Null when the actor is being deleted in this same operation, or
            // when there is no actor at all (seeders, scheduled commands).
            'user_id' => $user?->exists ? $user->getKey() : null,
            // Snapshotted so the entry still reads correctly if the account is
            // later renamed or removed.
            'user_name' => $user?->name ?? 'System',
            'user_role' => $user?->role,
            'event' => $event,
            'auditable_type' => $this->getMorphClass(),
            'auditable_id' => $this->getKey(),
            'description' => $this->auditLabel(),
            'old_values' => $old ?: null,
            'new_values' => $new ?: null,
            'ip_address' => $request?->ip(),
        ]);
    }
}
