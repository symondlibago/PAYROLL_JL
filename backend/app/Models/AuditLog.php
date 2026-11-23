<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use RuntimeException;

/**
 * One entry in the audit trail.
 *
 * Append-only by construction: updating or deleting an entry throws. An audit
 * log that can be quietly edited is not an audit log.
 */
class AuditLog extends Model
{
    public const EVENT_CREATED = 'created';
    public const EVENT_UPDATED = 'updated';
    public const EVENT_DELETED = 'deleted';
    public const EVENT_RESTORED = 'restored';
    public const EVENT_FORCE_DELETED = 'force_deleted';

    /** The log has no updated_at — nothing ever changes after it is written. */
    public const UPDATED_AT = null;

    protected $fillable = [
        'user_id',
        'user_name',
        'user_role',
        'event',
        'auditable_type',
        'auditable_id',
        'description',
        'old_values',
        'new_values',
        'ip_address',
    ];

    protected $casts = [
        'old_values' => 'array',
        'new_values' => 'array',
        'created_at' => 'datetime',
        'auditable_id' => 'integer',
    ];

    protected static function booted(): void
    {
        static::updating(function (): never {
            throw new RuntimeException('Audit log entries cannot be modified.');
        });

        static::deleting(function (): never {
            throw new RuntimeException('Audit log entries cannot be deleted.');
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function auditable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * Short class name, e.g. "OfficePayroll" — what the UI shows and filters on.
     */
    public function getRecordTypeAttribute(): string
    {
        return class_basename($this->auditable_type);
    }

    public function scopeRecordType(Builder $query, ?string $type): Builder
    {
        if (! $type) {
            return $query;
        }

        return $query->where('auditable_type', 'App\\Models\\'.$type);
    }

    public function scopeEvent(Builder $query, ?string $event): Builder
    {
        return $event ? $query->where('event', $event) : $query;
    }

    public function scopeByUser(Builder $query, ?int $userId): Builder
    {
        return $userId ? $query->where('user_id', $userId) : $query;
    }

    public function scopeBetween(Builder $query, ?string $from, ?string $to): Builder
    {
        if ($from) {
            $query->whereDate('created_at', '>=', $from);
        }

        if ($to) {
            $query->whereDate('created_at', '<=', $to);
        }

        return $query;
    }
}
