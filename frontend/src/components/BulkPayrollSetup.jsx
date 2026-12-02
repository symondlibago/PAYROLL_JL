import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { CheckCircle2, Layers, Users, X } from 'lucide-react'
import { initials } from '@/lib/format'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'

/**
 * Setup step for processing a batch of employees one after another.
 *
 * Pick the pay period, narrow by client and location, untick anyone to leave
 * out, and start. The actual processing then happens in the ordinary payroll
 * modal, one employee at a time, advancing on each save — so every premium and
 * deduction still gets the same per-person attention, without going back to the
 * table in between.
 *
 * Employees who already have payroll for the chosen period are shown but not
 * selectable: the API refuses a duplicate, so offering it would only produce an
 * error halfway through the batch.
 */
export function BulkPayrollSetup({ isOpen, onClose, onStart, employees, payrolls }) {
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [clientFilter, setClientFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState(() => new Set())

  useEffect(() => {
    if (!isOpen) return
    setPeriodStart('')
    setPeriodEnd('')
    setClientFilter('')
    setLocationFilter('')
    setSelectedIds(new Set())
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  const uniqueValues = (key) =>
    [...new Set(employees.map((employee) => employee[key]).filter(Boolean))].sort()

  /** Employee ids that already have a payroll row for the chosen period. */
  const alreadyProcessed = useMemo(() => {
    if (!periodStart || !periodEnd) return new Set()

    return new Set(
      payrolls
        .filter(
          (payroll) =>
            payroll.pay_period_start === periodStart && payroll.pay_period_end === periodEnd,
        )
        .map((payroll) => payroll.employee_id),
    )
  }, [payrolls, periodStart, periodEnd])

  const matching = useMemo(
    () =>
      employees
        .filter(
          (employee) =>
            (!clientFilter || employee.client_name === clientFilter) &&
            (!locationFilter || employee.department_location === locationFilter),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [employees, clientFilter, locationFilter],
  )

  const selectable = useMemo(
    () => matching.filter((employee) => !alreadyProcessed.has(employee.id)),
    [matching, alreadyProcessed],
  )

  // Default to everyone who can be processed whenever the filters or period
  // change — the common case is "all of them".
  useEffect(() => {
    setSelectedIds(new Set(selectable.map((employee) => employee.id)))
  }, [selectable])

  const toggle = (id) => {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const allSelected = selectable.length > 0 && selectedIds.size === selectable.length

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(selectable.map((employee) => employee.id)))
  }

  const canStart = periodStart && periodEnd && selectedIds.size > 0

  const start = () => {
    if (!canStart) return

    onStart({
      period: { start: periodStart, end: periodEnd },
      employees: selectable.filter((employee) => selectedIds.has(employee.id)),
    })
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18 }}
        role="dialog"
        aria-modal="true"
        className="form-solid flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between bg-rail px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-rail-foreground">
              <Layers className="h-4 w-4" />
              Bulk payroll
            </h2>
            <p className="mt-0.5 text-xs text-rail-muted">
              Process a group of employees one after another.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-2 text-rail-muted transition-colors hover:bg-rail-hover hover:text-rail-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto p-6">
          {/* Period */}
          <div className="relative z-30 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CustomDatePicker
              label="Pay period start"
              value={periodStart}
              onChange={setPeriodStart}
            />
            <CustomDatePicker
              label="Pay period end"
              value={periodEnd}
              onChange={setPeriodEnd}
              align="right"
            />
          </div>

          {/* Filters */}
          <div className="relative z-20 mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SearchableSelect
              label="Client"
              options={[
                { label: 'All clients', value: '' },
                ...uniqueValues('client_name').map((value) => ({ label: value, value })),
              ]}
              value={clientFilter}
              onChange={setClientFilter}
              placeholder="All clients"
            />
            <SearchableSelect
              label="Department / location"
              options={[
                { label: 'All locations', value: '' },
                ...uniqueValues('department_location').map((value) => ({ label: value, value })),
              ]}
              value={locationFilter}
              onChange={setLocationFilter}
              placeholder="All locations"
            />
          </div>

          {/* Employee list */}
          <div className="relative z-10 mt-6">
            <div className="mb-2 flex items-center justify-between">
              <p className="eyebrow">
                Employees ({selectedIds.size} of {selectable.length} selected)
              </p>
              {selectable.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-xs font-semibold text-accent transition-opacity hover:opacity-80"
                >
                  {allSelected ? 'Clear all' : 'Select all'}
                </button>
              )}
            </div>

            {!periodStart || !periodEnd ? (
              <p className="rounded-lg bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
                Choose a pay period to see who can be processed.
              </p>
            ) : matching.length === 0 ? (
              <p className="rounded-lg bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
                No employees match these filters.
              </p>
            ) : (
              <ul className="scroll-slim max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {matching.map((employee) => {
                  const processed = alreadyProcessed.has(employee.id)
                  const checked = selectedIds.has(employee.id)

                  return (
                    <li key={employee.id}>
                      <label
                        className={`flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                          processed ? 'opacity-60' : 'cursor-pointer hover:bg-muted'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={processed}
                          checked={checked && !processed}
                          onChange={() => toggle(employee.id)}
                          className="h-4 w-4 shrink-0 rounded border-line accent-[var(--primary)]"
                        />

                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-[10px] font-bold text-accent-foreground">
                          {initials(employee.name)}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{employee.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {employee.position}
                            {employee.client_name ? ` · ${employee.client_name}` : ''}
                          </span>
                        </span>

                        {processed && (
                          <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-positive">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Processed
                          </span>
                        )}
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 gap-3 border-t border-line bg-muted/50 p-5">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            Cancel
          </button>
          <button
            onClick={start}
            disabled={!canStart}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Users className="h-4 w-4" />
            Start — {selectedIds.size} employee{selectedIds.size === 1 ? '' : 's'}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

export default BulkPayrollSetup
