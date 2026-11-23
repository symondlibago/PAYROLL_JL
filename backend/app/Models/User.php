<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    // The Auditable trait never records password, pin or remember_token, so a
    // credential change is logged as having happened without logging the value.
    use Auditable, HasApiTokens, HasFactory, Notifiable;

    /**
     * Unrestricted. Always holds every ability, including ones added later, and
     * is the only role that can create or edit another administrator.
     */
    public const ROLE_ADMIN = 'admin';

    /**
     * Restricted. Reaches exactly the pages ticked on their account and nothing
     * else — see the `permissions` column and App\Support\Permissions.
     */
    public const ROLE_STAFF = 'staff';

    public const ROLES = [self::ROLE_ADMIN, self::ROLE_STAFF];

    /** Exactly six digits. */
    public const PIN_LENGTH = 6;

    protected $fillable = [
        'name',
        'username',
        'email',
        'password',
        'pin',
        'role',
        'permissions',
        'is_active',
    ];

    protected $hidden = [
        'password',
        'pin',
        'remember_token',
    ];

    protected $casts = [
        'email_verified_at' => 'datetime',
        // Both are hashed on assignment, so a plain value can never be written
        // to either column by accident.
        'password' => 'hashed',
        'pin' => 'hashed',
        'permissions' => 'array',
        'is_active' => 'boolean',
    ];

    public function auditLabel(): string
    {
        return $this->name.' ('.$this->username.')';
    }

    public function isAdmin(): bool
    {
        return $this->role === self::ROLE_ADMIN;
    }

    public function isActive(): bool
    {
        // Null only happens on a record built in memory before the column's
        // default applies; treat it as active, matching the database default.
        return $this->is_active ?? true;
    }

    public function hasPin(): bool
    {
        return filled($this->pin);
    }

    /**
     * Everything this account is allowed to do.
     *
     * Administrators are resolved against the live catalogue rather than a
     * stored list, so a page added next month is theirs immediately and no
     * migration is needed to keep them working.
     *
     * @return array<int, string>
     */
    public function abilities(): array
    {
        if (! $this->isActive()) {
            return [];
        }

        return $this->isAdmin()
            ? Permissions::all()
            : Permissions::normalize($this->permissions);
    }

    public function hasPermission(string $ability): bool
    {
        return in_array($ability, $this->abilities(), true);
    }

    /**
     * True only if every one of the given abilities is held.
     *
     * Used when one user grants access to another: you cannot hand out what you
     * do not have.
     *
     * @param  array<int, string>  $abilities
     */
    public function hasAllPermissions(array $abilities): bool
    {
        return array_diff($abilities, $this->abilities()) === [];
    }

    /**
     * The only shape of this record the API ever sends out.
     *
     * Defined once so no endpoint can accidentally start leaking the password
     * or PIN hash. `has_pin` is a boolean: whether a PIN is set is useful to the
     * settings screen, the hash itself is nobody's business.
     *
     * @return array<string, mixed>
     */
    public function toProfileArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'email' => $this->email,
            'role' => $this->role,
            'has_pin' => $this->hasPin(),
            'is_active' => $this->isActive(),
            // Resolved, not raw: an administrator's stored column is empty but
            // their abilities are everything. The frontend hides navigation and
            // buttons from this list, so it has to be the effective set.
            'permissions' => $this->abilities(),
        ];
    }

    /**
     * The shape the user-management list renders.
     *
     * Adds the few fields that only matter when looking at somebody else's
     * account, and keeps the raw stored ticks separate from the resolved
     * abilities so the edit form can show what was actually saved.
     *
     * @return array<string, mixed>
     */
    public function toManagementArray(): array
    {
        return array_merge($this->toProfileArray(), [
            'granted_permissions' => Permissions::normalize($this->permissions),
            'created_at' => $this->created_at?->toJSON(),
        ]);
    }

    /**
     * Find an account by either of its sign-in identifiers.
     *
     * Usernames and email addresses live in the same namespace from the user's
     * point of view: whichever they type, they expect to be recognised.
     */
    public static function findByIdentifier(?string $identifier): ?self
    {
        if (blank($identifier)) {
            return null;
        }

        $identifier = mb_strtolower(trim($identifier));

        return static::query()
            ->whereRaw('LOWER(email) = ?', [$identifier])
            ->orWhereRaw('LOWER(username) = ?', [$identifier])
            ->first();
    }
}
