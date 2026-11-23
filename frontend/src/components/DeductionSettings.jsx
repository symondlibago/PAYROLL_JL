import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Info, Loader2, Save, Undo2 } from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { peso } from '@/lib/format'
import { PERMISSIONS } from '@/lib/permissions'
import { ErrorSummary, Toast } from './Feedback'

const GROUP_LABELS = {
  government: 'Government contributions',
  loan: 'Loans',
  other: 'Other deductions',
}

const GROUP_ORDER = ['government', 'loan', 'other']

/**
 * Standing deduction amounts.
 *
 * Each benefit has an amount and an "apply to all" tick. When payroll is
 * processed, every ticked benefit pre-fills with its amount, so accounting is
 * not retyping SSS and Pag-IBIG for every employee. Anything typed on the
 * payroll form itself still wins, so one person's different figure is a normal
 * override rather than a fight with the defaults.
 *
 * Changing an amount here never touches payroll that has already been
 * processed — each payroll record stores the amounts actually deducted.
 */
export default function DeductionSettings() {
  // Opening this page needs `deductions.view`; changing the amounts needs
  // `deductions.manage` on top of it, which is a separate tick.
  const { can } = useAuth()
  const canManage = can(PERMISSIONS.DEDUCTIONS_MANAGE)

  const [rows, setRows] = useState([])
  const [original, setOriginal] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [toast, setToast] = useState(null)

  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setLoadError(null)

    try {
      const response = await api.listDeductionSettings(signal)
      const data = (response.data ?? []).map((row) => ({
        ...row,
        amount: row.amount ?? '0.00',
        employer_multiplier: row.employer_multiplier ?? '',
      }))

      setRows(data)
      setOriginal(data)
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

  const update = (key, field, value) => {
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    )
  }

  const isDirty = useMemo(
    () => JSON.stringify(rows) !== JSON.stringify(original),
    [rows, original],
  )

  const grouped = useMemo(() => {
    const buckets = Object.fromEntries(GROUP_ORDER.map((group) => [group, []]))

    for (const row of rows) {
      ;(buckets[row.group] ?? buckets.other).push(row)
    }

    return buckets
  }, [rows])

  const appliedCount = rows.filter((row) => row.apply_to_all && row.is_active).length

  const save = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setSaveError(null)

    try {
      const response = await api.saveDeductionSettings(
        rows.map((row) => ({
          key: row.key,
          amount: Number.parseFloat(row.amount) || 0,
          apply_to_all: Boolean(row.apply_to_all),
          is_active: Boolean(row.is_active),
          employer_multiplier:
            row.employer_multiplier === '' || row.employer_multiplier === null
              ? null
              : Number.parseFloat(row.employer_multiplier),
        })),
      )

      const saved = (response.data ?? []).map((row) => ({
        ...row,
        amount: row.amount ?? '0.00',
        employer_multiplier: row.employer_multiplier ?? '',
      }))

      setRows(saved)
      setOriginal(saved)
      setToast({ tone: 'success', message: response.message })
    } catch (error) {
      setSaveError(error)
    } finally {
      setIsSaving(false)
    }
  }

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
          <p className="mt-3 text-sm font-medium">Could not load deduction settings</p>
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
    <div className="mx-auto max-w-4xl space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Deduction settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {appliedCount} of {rows.length} benefits pre-fill automatically when payroll is
            processed.
          </p>
        </div>

        {canManage && isDirty && (
          <button
            onClick={() => setRows(original)}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            <Undo2 className="h-4 w-4" />
            Discard changes
          </button>
        )}
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
        <Info className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
        <p className="text-xs leading-relaxed text-accent-foreground">
          <strong>Apply to all</strong> fills the field in for every employee when their payroll
          is processed — you can still type a different figure for one person, and that wins.
          Changing an amount here only affects payroll processed from now on; records already
          saved keep the amounts they were computed with.
        </p>
      </div>

      {!canManage && (
        <p className="rounded-lg bg-muted px-4 py-3 text-xs text-muted-foreground">
          You have read-only access here. Ask an administrator to let you change the amounts
          if you need to.
        </p>
      )}

      <form onSubmit={save} className="space-y-6">
        {saveError && <ErrorSummary error={saveError} />}

        {GROUP_ORDER.map((group) =>
          grouped[group].length === 0 ? null : (
            <section key={group} className="panel overflow-hidden">
              <div className="border-b border-line bg-muted/60 px-5 py-3">
                <h2 className="text-sm font-semibold">{GROUP_LABELS[group]}</h2>
              </div>

              <div className="divide-y divide-line">
                {grouped[group].map((row) => (
                  <div
                    key={row.key}
                    className={`grid grid-cols-1 items-start gap-4 px-5 py-4 sm:grid-cols-12 ${
                      row.is_active ? '' : 'opacity-55'
                    }`}
                  >
                    {/* Name */}
                    <div className="sm:col-span-4">
                      <p className="text-sm font-medium">{row.label}</p>
                      {row.description && (
                        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                          {row.description}
                        </p>
                      )}
                    </div>

                    {/* Amount */}
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`amount-${row.key}`}
                        className="eyebrow mb-1 block sm:hidden"
                      >
                        Amount
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                          ₱
                        </span>
                        <input
                          id={`amount-${row.key}`}
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          disabled={!canManage}
                          value={row.amount}
                          onChange={(event) => update(row.key, 'amount', event.target.value)}
                          onFocus={(event) => event.target.select()}
                          className="w-full rounded-lg border border-line bg-input py-2 pl-7 pr-3 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted"
                        />
                      </div>
                    </div>

                    {/* Employer share */}
                    <div className="sm:col-span-2">
                      {row.employer_share_column ? (
                        <>
                          <label
                            htmlFor={`er-${row.key}`}
                            className="eyebrow mb-1 block sm:hidden"
                          >
                            Employer ×
                          </label>
                          <input
                            id={`er-${row.key}`}
                            type="number"
                            step="0.001"
                            min="0"
                            inputMode="decimal"
                            disabled={!canManage}
                            placeholder="—"
                            title="Employer share, as a multiple of the employee share"
                            value={row.employer_multiplier}
                            onChange={(event) =>
                              update(row.key, 'employer_multiplier', event.target.value)
                            }
                            onFocus={(event) => event.target.select()}
                            className="w-full rounded-lg border border-line bg-input px-3 py-2 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted"
                          />
                          {row.employer_multiplier !== '' && row.amount > 0 && (
                            <p className="mt-1 text-right text-[10px] text-subtle">
                              ER {peso(row.amount * row.employer_multiplier)}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="hidden pt-2 text-center text-xs text-subtle sm:block">—</p>
                      )}
                    </div>

                    {/* Toggles */}
                    <div className="flex items-center gap-5 sm:col-span-3 sm:justify-end sm:pt-1.5">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={Boolean(row.apply_to_all)}
                          onChange={(event) =>
                            update(row.key, 'apply_to_all', event.target.checked)
                          }
                          className="h-4 w-4 rounded border-line accent-[var(--primary)] disabled:cursor-not-allowed"
                        />
                        Apply to all
                      </label>

                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={Boolean(row.is_active)}
                          onChange={(event) => update(row.key, 'is_active', event.target.checked)}
                          className="h-4 w-4 rounded border-line accent-[var(--primary)] disabled:cursor-not-allowed"
                        />
                        Active
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ),
        )}

        {canManage && (
          <div className="sticky bottom-0 flex items-center justify-between gap-4 rounded-xl border border-line bg-card/95 p-4 shadow-lg backdrop-blur">
            <p className="text-xs text-muted-foreground">
              {isDirty ? 'You have unsaved changes.' : 'All changes saved.'}
            </p>

            <button
              type="submit"
              disabled={isSaving || !isDirty}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save settings
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
