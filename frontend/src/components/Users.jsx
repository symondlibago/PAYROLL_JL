import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Power,
  Save,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { initials } from '@/lib/format'
import { PERMISSIONS } from '@/lib/permissions'
import { ConfirmDialog, ErrorSummary, Toast } from './Feedback'

const ROLE_ADMIN = 'admin'
const ROLE_STAFF = 'staff'

/**
 * Keep a tick set in the same shape the API stores.
 *
 * Mirrors Permissions::normalize() on the backend: an ability beyond `view`
 * implies `view`, because being allowed to edit a page you cannot open is not a
 * state worth being able to tick. Doing it here as well means the form never
 * shows something that would be silently changed on save.
 */
function toggleAbility(granted, ability, module) {
  const viewKey = `${module.key}.view`
  const isView = ability.key === viewKey

  if (granted.includes(ability.key)) {
    // Closing the page closes everything inside it.
    return isView
      ? granted.filter((key) => !key.startsWith(`${module.key}.`))
      : granted.filter((key) => key !== ability.key)
  }

  return isView ? [...granted, ability.key] : [...granted, viewKey, ability.key]
}

/** Chips summarising what one account reaches, for the list. */
function AccessSummary({ user, modules }) {
  if (user.role === ROLE_ADMIN) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
        <ShieldCheck className="h-3.5 w-3.5" />
        Everything
      </span>
    )
  }

  const reachable = modules.filter((module) =>
    user.permissions.includes(`${module.key}.view`),
  )

  if (reachable.length === 0) {
    return <span className="text-xs text-subtle">No pages</span>
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {reachable.map((module) => {
        // More than `view` alone means they can change things in there.
        const canChange = module.abilities.some(
          (ability) => !ability.is_view && user.permissions.includes(ability.key),
        )

        return (
          <span
            key={module.key}
            title={canChange ? `${module.label} — can make changes` : `${module.label} — read only`}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              canChange
                ? 'bg-primary/10 text-accent-foreground'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            {module.label}
            {canChange && <Pencil className="h-2.5 w-2.5" />}
          </span>
        )
      })}
    </div>
  )
}

/**
 * Add or edit an account.
 *
 * The tick grid is generated from the catalogue the API sent with the user
 * list, so a page added to the backend appears here without this file changing.
 */
function UserFormModal({ mode, user, meta, onClose, onSaved }) {
  const { can, isAdmin } = useAuth()
  const isCreate = mode === 'create'

  const [form, setForm] = useState(() => ({
    name: user?.name ?? '',
    username: user?.username ?? '',
    email: user?.email ?? '',
    password: '',
    password_confirmation: '',
    role: user?.role ?? ROLE_STAFF,
  }))

  const [granted, setGranted] = useState(() => user?.granted_permissions ?? [])
  const [removePin, setRemovePin] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState(null)

  const set = (field) => (event) =>
    setForm((previous) => ({ ...previous, [field]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setError(null)

    const payload = {
      name: form.name,
      username: form.username,
      email: form.email,
      role: form.role,
      permissions: granted,
    }

    // On an edit a blank password means "keep the current one", so the field is
    // left out entirely rather than sent empty.
    if (form.password) {
      payload.password = form.password
      payload.password_confirmation = form.password_confirmation
    }

    if (removePin) {
      payload.remove_pin = true
    }

    try {
      const response = isCreate
        ? await api.createUser(payload)
        : await api.updateUser(user.id, payload)

      onSaved(response.message, response.data)
    } catch (caught) {
      setError(caught)
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="form-solid flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-card shadow-2xl">
        {/* ---- Header -------------------------------------------------- */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 className="font-semibold">
              {isCreate ? 'Add a user' : `Edit ${user.name}`}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isCreate
                ? 'They sign in with either their username or their email address.'
                : 'Leave the password blank to keep the one they already have.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-subtle transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* ---- Body (the only scrolling part) -------------------------- */}
        <form id="user-form" onSubmit={submit} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {error && <ErrorSummary error={error} />}

          {/* Details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="eyebrow mb-1.5 block">Full name</span>
              <input
                required
                value={form.name}
                onChange={set('name')}
                className="w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </label>

            <label className="block">
              <span className="eyebrow mb-1.5 block">Username</span>
              <input
                required
                value={form.username}
                onChange={set('username')}
                placeholder="jdelacruz"
                className="w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="eyebrow mb-1.5 block">Email address</span>
              <input
                required
                type="email"
                value={form.email}
                onChange={set('email')}
                className="w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </label>

            <label className="block">
              <span className="eyebrow mb-1.5 block">
                {isCreate ? 'Password' : 'New password'}
              </span>
              <input
                required={isCreate}
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={set('password')}
                placeholder={isCreate ? '' : 'Leave blank to keep'}
                className="w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <span className="mt-1 block text-[11px] text-subtle">
                At least 10 characters, with letters and numbers.
              </span>
            </label>

            <label className="block">
              <span className="eyebrow mb-1.5 block">Confirm password</span>
              <input
                required={isCreate || Boolean(form.password)}
                type="password"
                autoComplete="new-password"
                value={form.password_confirmation}
                onChange={set('password_confirmation')}
                className="w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {!isCreate && (
                <span className="mt-1 block text-[11px] text-subtle">
                  Setting a password signs them out everywhere.
                </span>
              )}
            </label>
          </div>

          {/* Forgotten PIN. Offered only when there is one to clear, because a
              PIN can be removed from here but never set — one chosen by
              somebody else is known to them, and so is not a second factor.
              When there is none, the form says so rather than showing nothing:
              an absent control reads as a missing feature. */}
          {!isCreate && !user?.has_pin && (
            <p className="flex items-start gap-2 rounded-lg bg-muted px-3.5 py-3 text-[11px] leading-snug text-muted-foreground">
              <KeyRound className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>
                No PIN set — {user?.name?.split(' ')[0] ?? 'they'} signs in with a password
                only. A PIN can only be set by the account holder, from their own Settings
                page. Once there is one, you can clear it here if they forget it.
              </span>
            </p>
          )}

          {!isCreate && user?.has_pin && (
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                removePin ? 'border-warning bg-warning-soft' : 'border-line hover:bg-muted'
              }`}
            >
              <input
                type="checkbox"
                checked={removePin}
                onChange={(event) => setRemovePin(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-[var(--primary)]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <KeyRound className="h-3.5 w-3.5" />
                  Clear their 6-digit PIN
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                  For somebody locked out because they have forgotten it — a PIN cannot be
                  recovered any other way, since it is asked for before they can reach their
                  own settings. They will sign in with their password alone and can set a new
                  PIN from Settings afterwards.
                </span>
              </span>
            </label>
          )}

          {/* Role */}
          <fieldset>
            <legend className="eyebrow mb-2">Role</legend>

            <div className="grid gap-3 sm:grid-cols-2">
              {meta.roles.map((role) => {
                // Only an administrator can create or edit another one.
                const isLocked = role.value === ROLE_ADMIN && !isAdmin

                return (
                  <label
                    key={role.value}
                    title={
                      isLocked
                        ? 'Only an administrator can create an administrator.'
                        : undefined
                    }
                    className={`flex gap-3 rounded-lg border p-3.5 transition-colors ${
                      form.role === role.value
                        ? 'border-primary bg-primary/5'
                        : 'border-line hover:bg-muted'
                    } ${isLocked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                  >
                    <input
                      type="radio"
                      name="role"
                      disabled={isLocked}
                      checked={form.role === role.value}
                      onChange={() => setForm((p) => ({ ...p, role: role.value }))}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{role.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                        {role.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* Page access */}
          {form.role === ROLE_ADMIN ? (
            <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
              <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
              <p className="text-xs leading-relaxed text-accent-foreground">
                Administrators reach every page, including any added in future, and cannot be
                restricted. Choose <strong>Restricted user</strong> above to pick pages one by
                one.
              </p>
            </div>
          ) : (
            <fieldset>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <legend className="eyebrow">Pages this person can open</legend>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-subtle">Start from:</span>
                  {meta.presets.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      title={preset.description}
                      // A preset the actor cannot fully grant would only be
                      // refused on save, so it is not offered.
                      disabled={!preset.abilities.every((ability) => can(ability))}
                      onClick={() => setGranted(preset.abilities)}
                      className="rounded-full border border-line px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {preset.label}
                    </button>
                  ))}
                  {granted.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGranted([])}
                      className="rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                {meta.modules.map((module) => {
                  const viewKey = `${module.key}.view`
                  const isOpen = granted.includes(viewKey)

                  return (
                    <div key={module.key} className="bg-card">
                      {module.abilities.map((ability) => {
                        const isTicked = granted.includes(ability.key)
                        // Nobody can grant access they do not hold themselves.
                        const isLocked = !can(ability.key)

                        return (
                          <label
                            key={ability.key}
                            title={
                              isLocked
                                ? 'You do not have this access yourself, so you cannot grant it.'
                                : undefined
                            }
                            className={`flex items-start gap-3 px-4 transition-colors ${
                              ability.is_view
                                ? 'py-3 hover:bg-muted/60'
                                : 'border-t border-line/60 bg-muted/20 py-2.5 pl-10 hover:bg-muted/50'
                            } ${isLocked ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              disabled={isLocked}
                              checked={isTicked}
                              onChange={() =>
                                setGranted((previous) => toggleAbility(previous, ability, module))
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-[var(--primary)] disabled:cursor-not-allowed"
                            />

                            <span className="min-w-0 flex-1">
                              <span
                                className={`block ${
                                  ability.is_view
                                    ? 'text-sm font-medium'
                                    : 'text-[13px] font-medium'
                                }`}
                              >
                                {ability.is_view ? module.label : ability.label}
                              </span>
                              <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                                {ability.is_view
                                  ? module.summary
                                  : ability.description || ability.label}
                              </span>
                            </span>

                            {ability.is_view && !isOpen && (
                              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" />
                            )}
                          </label>
                        )
                      })}
                    </div>
                  )
                })}
              </div>

              <p className="mt-2 text-[11px] text-subtle">
                Ticking anything inside a page opens the page too. Everyone can always change
                their own name, password and PIN on the Settings page.
              </p>
            </fieldset>
          )}
        </form>

        {/* ---- Footer -------------------------------------------------- */}
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-line bg-muted/40 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60"
          >
            Cancel
          </button>

          <button
            type="submit"
            form="user-form"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isCreate ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {isCreate ? 'Create user' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Who can sign in, and which pages each of them reaches.
 *
 * Access is per account rather than per role: the usual reason for adding a
 * second person is that they should see less than you do. An administrator is
 * the one exception — unrestricted by definition, and always at least one of
 * them, so there is never a system nobody can administer.
 *
 * Accounts are deactivated rather than deleted. A deleted user would leave
 * their entries in the audit trail pointing at nobody, and that history is the
 * reason the trail exists.
 */
export default function Users() {
  const { user: me, isAdmin, can } = useAuth()
  const mayManage = can(PERMISSIONS.USERS_MANAGE)

  const [users, setUsers] = useState([])
  const [meta, setMeta] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [editing, setEditing] = useState(null)
  const [pendingStatus, setPendingStatus] = useState(null)
  const [isBusy, setIsBusy] = useState(false)
  const [toast, setToast] = useState(null)

  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setLoadError(null)

    try {
      const response = await api.listUsers(signal)
      setUsers(response.data ?? [])
      setMeta(response.meta ?? null)
    } catch (error) {
      if (error.name === 'AbortError') return
      setLoadError(error.message)
    } finally {
      // Not on an abort: React StrictMode aborts the first request in
        // development, and clearing the flag here would render the
        // "could not load" panel for a frame before the real response.
        if (! signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  /**
   * Why this row cannot be managed from here, or null if it can.
   *
   * The API enforces all three of these; saying so up front saves a round trip
   * that could only ever be refused.
   */
  const refusalFor = (row) => {
    if (row.id === me?.id) return 'This is you. Your own details are on the Settings page.'
    if (isAdmin) return null
    if (row.role === ROLE_ADMIN) return 'Only an administrator can manage an administrator.'
    if (!row.permissions.every((ability) => can(ability))) {
      return 'This account has access you do not have yourself.'
    }
    return null
  }

  const applyStatus = async () => {
    setIsBusy(true)

    try {
      const response = await api.setUserActive(pendingStatus.row.id, !pendingStatus.row.is_active)
      setUsers((previous) =>
        previous.map((row) => (row.id === response.data.id ? response.data : row)),
      )
      setToast({ tone: 'success', message: response.message })
      setPendingStatus(null)
    } catch (error) {
      setToast({ tone: 'error', message: error.message })
    } finally {
      setIsBusy(false)
    }
  }

  const activeCount = useMemo(() => users.filter((row) => row.is_active).length, [users])

  if (isLoading) {
    return (
      <div className="grid place-items-center py-24">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl p-6 lg:p-8">
        <div className="panel p-8 text-center">
          <AlertTriangle className="mx-auto h-9 w-9 text-negative" />
          <p className="mt-3 text-sm font-medium">Could not load users</p>
          <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
          <button
            onClick={() => load()}
            className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {/* ---- Header ---------------------------------------------------- */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Users &amp; access</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeCount} active {activeCount === 1 ? 'account' : 'accounts'}
            {users.length !== activeCount && ` · ${users.length - activeCount} deactivated`}
          </p>
        </div>

        {mayManage && (
          <button
            onClick={() => setEditing({ mode: 'create' })}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground"
          >
            <UserPlus className="h-4 w-4" />
            Add user
          </button>
        )}
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
        <Info className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
        <p className="text-xs leading-relaxed text-accent-foreground">
          Access is set per person, not per role. Tick the pages someone should reach and they
          will see nothing else — the navigation hides what they cannot open, and the server
          refuses it even if they type the address by hand. <strong>Deactivating</strong> ends
          their sessions straight away and keeps their history in the audit trail.
        </p>
      </div>

      {!mayManage && (
        <p className="rounded-lg bg-muted px-4 py-3 text-xs text-muted-foreground">
          You can see who has access but not change it. Ask an administrator if somebody needs
          adding or restricting.
        </p>
      )}

      {/* ---- List ------------------------------------------------------ */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="border-b border-line bg-muted/60">
              <tr>
                <th className="px-5 py-3 eyebrow text-left">Person</th>
                <th className="px-5 py-3 eyebrow text-left">Role</th>
                <th className="px-5 py-3 eyebrow text-left">Can open</th>
                <th className="px-5 py-3 eyebrow text-left">Status</th>
                {mayManage && <th className="px-5 py-3 eyebrow text-right">Actions</th>}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {users.map((row) => {
                const refusal = mayManage ? refusalFor(row) : 'You cannot change access.'

                return (
                  <tr
                    key={row.id}
                    className={`transition-colors hover:bg-muted/40 ${
                      row.is_active ? '' : 'opacity-60'
                    }`}
                  >
                    {/* Person */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-bold text-accent-foreground">
                          {initials(row.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-medium">
                            {row.name}
                            {row.id === me?.id && (
                              <span className="rounded bg-muted px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                You
                              </span>
                            )}
                            {row.has_pin && (
                              <KeyRound
                                className="h-3 w-3 shrink-0 text-subtle"
                                title="Signs in with a PIN as well as a password"
                              />
                            )}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            @{row.username} · {row.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Role */}
                    <td className="px-5 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                          row.role === ROLE_ADMIN
                            ? 'bg-primary/15 text-accent-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {row.role === ROLE_ADMIN ? 'Admin' : 'Restricted'}
                      </span>
                    </td>

                    {/* Access */}
                    <td className="max-w-xs px-5 py-3.5">
                      <AccessSummary user={row} modules={meta?.modules ?? []} />
                    </td>

                    {/* Status */}
                    <td className="px-5 py-3.5">
                      {row.is_active ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-positive">
                          <Check className="h-3.5 w-3.5" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <Power className="h-3.5 w-3.5" />
                          Deactivated
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    {mayManage && (
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setEditing({ mode: 'edit', user: row })}
                            disabled={Boolean(refusal)}
                            title={refusal ?? `Edit ${row.name}`}
                            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          <button
                            onClick={() => setPendingStatus({ row })}
                            disabled={Boolean(refusal)}
                            title={
                              refusal ??
                              (row.is_active
                                ? `Deactivate ${row.name}`
                                : `Let ${row.name} sign in again`)
                            }
                            className={`rounded-md p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
                              row.is_active
                                ? 'text-muted-foreground hover:bg-negative-soft hover:text-negative'
                                : 'text-muted-foreground hover:bg-muted hover:text-positive'
                            }`}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ---- Add / edit ------------------------------------------------ */}
      {editing && meta && (
        <UserFormModal
          mode={editing.mode}
          user={editing.user}
          meta={meta}
          onClose={() => setEditing(null)}
          onSaved={(message, saved) => {
            setUsers((previous) =>
              editing.mode === 'create'
                ? [...previous, saved]
                : previous.map((row) => (row.id === saved.id ? saved : row)),
            )
            setEditing(null)
            setToast({ tone: 'success', message })
            // A create changes the ordering the API applies, so re-read rather
            // than guess where the new row belongs.
            if (editing.mode === 'create') load()
          }}
        />
      )}

      {/* ---- Deactivate / reactivate ----------------------------------- */}
      <ConfirmDialog
        isOpen={Boolean(pendingStatus)}
        isBusy={isBusy}
        title={
          pendingStatus?.row.is_active
            ? `Deactivate ${pendingStatus.row.name}?`
            : `Let ${pendingStatus?.row.name} back in?`
        }
        description={
          pendingStatus?.row.is_active
            ? 'They will be signed out everywhere immediately and will not be able to sign in '
              + 'again. Their account and everything they have done is kept, and you can '
              + 'reverse this at any time.'
            : 'They will be able to sign in again with their existing password, and will get '
              + 'back exactly the pages they had before.'
        }
        confirmLabel={pendingStatus?.row.is_active ? 'Deactivate' : 'Reactivate'}
        onConfirm={applyStatus}
        onCancel={() => setPendingStatus(null)}
      />
    </div>
  )
}
