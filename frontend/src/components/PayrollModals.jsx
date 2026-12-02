import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Banknote, Calendar, Clock, Loader2, Save, Wallet, X } from 'lucide-react'
import {
  PAYROLL_INPUT_FIELDS,
  PAYROLL_RATES,
  employerShare,
  percent,
  previewPayroll,
} from '@/lib/payrollRates'
import { MODES_OF_PAYMENT, STATUS_VALUES } from '@/lib/payrollStatus'
import { peso, shortDate, toDateInput, toNumber } from '@/lib/format'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'
import { ErrorSummary } from './Feedback'

/* ========================================================================== */
/* Pieces                                                                     */
/* ========================================================================== */

function SectionHeader({ icon: Icon, title }) {
  return (
    <div className="mb-3 flex items-center gap-2 border-b border-line pb-1.5">
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {title}
      </span>
    </div>
  )
}

function NumberInput({ label, value, onChange, readOnly = false, className = '', error }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label className="block truncate text-[10px] font-bold uppercase text-muted-foreground" title={label}>
        {label}
      </label>
      <input
        type="number"
        step="0.01"
        inputMode="decimal"
        value={value ?? ''}
        onChange={(event) => !readOnly && onChange(event.target.value)}
        readOnly={readOnly}
        onFocus={(event) => !readOnly && event.target.select()}
        placeholder="0"
        className={`w-full rounded border px-2 py-1.5 text-right text-sm transition-colors ${
          readOnly
            ? 'cursor-not-allowed border-line bg-muted text-muted-foreground'
            : error
              ? 'border-negative bg-card focus:outline-none focus:ring-1 focus:ring-negative'
              : 'border-line bg-card focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary'
        }`}
      />
    </div>
  )
}

function TextInput({ label, value, onChange, placeholder }) {
  return (
    <div className="space-y-1">
      <label className="block truncate text-[10px] font-bold uppercase text-muted-foreground">
        {label}
      </label>
      <input
        type="text"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded border border-line bg-card px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
      />
    </div>
  )
}

/** Paired day/hour entry, which is how premiums are recorded. */
function DayHourInput({ label, dayValue, onDayChange, hourValue, onHourChange }) {
  const cell =
    'w-full rounded border border-line bg-card py-1.5 pl-1 pr-6 text-right text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary'

  return (
    <div className="space-y-1">
      <label className="block truncate text-[10px] font-bold uppercase text-muted-foreground" title={label}>
        {label}
      </label>
      <div className="flex gap-1">
        <div className="relative w-1/2">
          <input
            type="number"
            step="0.01"
            inputMode="decimal"
            value={dayValue ?? ''}
            onChange={(event) => onDayChange(event.target.value)}
            onFocus={(event) => event.target.select()}
            placeholder="0"
            aria-label={`${label} — days`}
            className={cell}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-subtle">
            D
          </span>
        </div>
        <div className="relative w-1/2">
          <input
            type="number"
            step="0.01"
            inputMode="decimal"
            value={hourValue ?? ''}
            onChange={(event) => onHourChange(event.target.value)}
            onFocus={(event) => event.target.select()}
            placeholder="0"
            aria-label={`${label} — hours`}
            className={cell}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-subtle">
            H
          </span>
        </div>
      </div>
    </div>
  )
}

function DetailRow({ label, value, subLabel, isDeduction = false, isBold = false }) {
  return (
    <div
      className={`flex items-start justify-between border-b border-dashed border-line py-1.5 last:border-0 ${
        isBold ? 'font-bold' : 'text-sm'
      }`}
    >
      <div className="flex min-w-0 flex-col">
        <span className="text-muted-foreground">{label}</span>
        {subLabel && <span className="text-[10px] font-normal text-subtle">{subLabel}</span>}
      </div>
      <span className={`shrink-0 tabular-nums ${isDeduction ? 'text-negative' : ''}`}>
        {typeof value === 'number' ? peso(value) : value}
      </span>
    </div>
  )
}

/* ========================================================================== */
/* Process / edit payroll                                                     */
/* ========================================================================== */

const BLANK_FORM = Object.fromEntries(PAYROLL_INPUT_FIELDS.map((field) => [field, '']))

/**
 * @param {object} props
 * @param {object|null} props.queue
 *   Bulk mode. `{ position, total, employee, period, onSkip }` — the employee
 *   and pay period are fixed by the queue, the operator fills in the rest, and
 *   saving advances to the next person instead of closing.
 */
export function ProcessPayrollModal({
  isOpen,
  onClose,
  onSubmit,
  employees,
  isLoading,
  initialData,
  queue = null,
}) {
  const isEditing = Boolean(initialData)
  const isQueued = Boolean(queue)
  const queuedEmployeeId = queue?.employee?.id ?? null

  const [form, setForm] = useState(BLANK_FORM)
  const [employeeId, setEmployeeId] = useState('')
  const [error, setError] = useState(null)

  const [clientFilter, setClientFilter] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')

  useEffect(() => {
    if (!isOpen) return

    setError(null)

    // Bulk mode: a fresh blank form per employee, with the queue's period and
    // the employee's own bank already filled in. Re-runs on every advance,
    // because queuedEmployeeId is a dependency.
    if (queue) {
      const bank = queue.employee?.bank_type
      const mode = MODES_OF_PAYMENT.includes(bank) ? bank : 'Cash'

      setForm({
        ...BLANK_FORM,
        status: 'Pending',
        mode_of_payment: mode,
        pay_period_start: queue.period?.start ?? '',
        pay_period_end: queue.period?.end ?? '',
      })
      setEmployeeId(queue.employee?.id ?? '')
      return
    }

    if (initialData) {
      // Pull across only the fields this form is allowed to submit, so computed
      // figures from the stored record are never echoed back as if they were
      // inputs.
      const next = { ...BLANK_FORM }
      for (const field of PAYROLL_INPUT_FIELDS) {
        next[field] = initialData[field] ?? ''
      }
      next.pay_period_start = toDateInput(initialData.pay_period_start)
      next.pay_period_end = toDateInput(initialData.pay_period_end)

      setForm(next)
      setEmployeeId(initialData.employee_id)
    } else {
      setForm({ ...BLANK_FORM, status: 'Pending', mode_of_payment: 'Cash' })
      setEmployeeId('')
      setClientFilter('')
      setDepartmentFilter('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialData, queuedEmployeeId])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }))

  const uniqueClients = useMemo(
    () => [...new Set(employees.map((employee) => employee.client_name).filter(Boolean))].sort(),
    [employees],
  )

  const uniqueDepartments = useMemo(
    () =>
      [...new Set(employees.map((employee) => employee.department_location).filter(Boolean))].sort(),
    [employees],
  )

  const employeeOptions = useMemo(
    () =>
      employees
        .filter(
          (employee) =>
            (!clientFilter || employee.client_name === clientFilter) &&
            (!departmentFilter || employee.department_location === departmentFilter),
        )
        .map((employee) => ({ value: employee.id, label: `${employee.name} (${employee.position})` })),
    [employees, clientFilter, departmentFilter],
  )

  const selectedEmployee = useMemo(
    () => queue?.employee ?? employees.find((employee) => employee.id === employeeId) ?? null,
    [queue, employees, employeeId],
  )

  /**
   * Rates used for the preview.
   *
   * When editing, the record's own stored rates are used — the server prices an
   * edit at the rate the period was originally processed at, so the preview has
   * to do the same or the two would disagree.
   */
  const rates = useMemo(() => {
    if (isEditing && initialData) {
      return {
        daily: toNumber(initialData.daily_rate),
        hourly: toNumber(initialData.hourly_rate),
      }
    }

    return {
      daily: toNumber(selectedEmployee?.rate),
      hourly: toNumber(selectedEmployee?.hourly_rate),
    }
  }, [isEditing, initialData, selectedEmployee])

  const preview = useMemo(
    () => previewPayroll(form, rates.daily, rates.hourly),
    [form, rates],
  )

  const handleEmployeeChange = (value) => {
    setEmployeeId(value)

    const employee = employees.find((candidate) => candidate.id === value)
    const bank = employee?.bank_type
    const mode = MODES_OF_PAYMENT.includes(bank) ? bank : 'Cash'

    update('mode_of_payment', mode)
  }

  const handleSubmit = async () => {
    setError(null)

    // Blank numeric inputs are sent as null, which the API treats as zero.
    const payload = Object.fromEntries(
      PAYROLL_INPUT_FIELDS.map((field) => [field, form[field] === '' ? null : form[field]]),
    )

    if (isEditing) {
      payload.id = initialData.id
    } else {
      payload.employee_id = employeeId
    }

    const result = await onSubmit(payload)

    if (result && !result.ok) setError(result.error)
  }

  if (!isOpen) return null

  const fieldError = (field) => error?.fieldError?.(field) ?? null
  const canSubmit = isEditing ? true : Boolean(employeeId)

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18 }}
        role="dialog"
        aria-modal="true"
        className="form-solid flex h-[92vh] w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl border border-line bg-background shadow-2xl"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-line bg-rail">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="min-w-0">
              <h2 className="truncate font-semibold text-rail-foreground">
                {isQueued
                  ? queue.employee?.name
                  : isEditing
                    ? 'Edit payroll record'
                    : 'Process new payroll'}
              </h2>
              <p className="truncate text-xs text-rail-muted">
                {isQueued
                  ? `${queue.employee?.position} · ${queue.employee?.client_name || 'No client'}`
                  : 'Verify every figure before processing — the server recomputes all totals.'}
              </p>
            </div>

            <div className="flex items-center gap-4">
              {isQueued && (
                <span className="whitespace-nowrap rounded-full bg-primary/20 px-3 py-1 text-xs font-bold text-indigo-200">
                  {queue.position} of {queue.total}
                </span>
              )}
              <button
                onClick={onClose}
                aria-label="Close"
                className="rounded-md p-2 text-rail-muted transition-colors hover:bg-rail-hover hover:text-rail-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Progress through the queue */}
          {isQueued && (
            <div className="h-1 w-full bg-rail-hover">
              <div
                className="h-full bg-primary transition-[width] duration-300"
                style={{ width: `${((queue.position - 1) / queue.total) * 100}%` }}
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-5">
              <ErrorSummary error={error} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Inputs */}
            <div className="space-y-6 xl:col-span-8">
              {/* Employee & period */}
              <div className="panel space-y-4 p-5">
                {/* The employee picker's own filters — not needed when the
                    employee is already fixed, by an edit or by the batch. */}
                {!isEditing && !isQueued && (
                  <div className="grid grid-cols-1 gap-4 border-b border-line pb-4 md:grid-cols-2">
                    <SearchableSelect
                      label="Filter by client"
                      options={[
                        { label: 'All clients', value: '' },
                        ...uniqueClients.map((client) => ({ label: client, value: client })),
                      ]}
                      value={clientFilter}
                      onChange={setClientFilter}
                      placeholder="All clients"
                    />
                    <SearchableSelect
                      label="Filter by dept / location"
                      options={[
                        { label: 'All locations', value: '' },
                        ...uniqueDepartments.map((dept) => ({ label: dept, value: dept })),
                      ]}
                      value={departmentFilter}
                      onChange={setDepartmentFilter}
                      placeholder="All locations"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {isQueued ? (
                    <div className="space-y-1.5">
                      <span className="eyebrow block">Employee</span>
                      <p className="rounded-lg border border-line bg-muted px-3 py-2 text-sm font-medium">
                        {queue.employee?.name}
                      </p>
                      <p className="text-[11px] text-subtle">
                        Set by the batch — use Skip to leave this person out.
                      </p>
                    </div>
                  ) : isEditing ? (
                    <div className="space-y-1.5">
                      <span className="eyebrow block">Employee</span>
                      <p className="rounded-lg border border-line bg-muted px-3 py-2 text-sm font-medium">
                        {initialData.employee_name}
                      </p>
                      <p className="text-[11px] text-subtle">
                        An employee cannot be changed after processing. Delete and reprocess
                        instead.
                      </p>
                    </div>
                  ) : (
                    <SearchableSelect
                      label="Employee"
                      options={employeeOptions}
                      value={employeeId}
                      onChange={handleEmployeeChange}
                      placeholder={
                        employeeOptions.length === 0 ? 'No employees found' : 'Select employee…'
                      }
                    />
                  )}

                  <SearchableSelect
                    label="Status"
                    options={STATUS_VALUES.map((status) => ({ value: status, label: status }))}
                    value={form.status}
                    onChange={(value) => update('status', value)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <SearchableSelect
                    label="Mode of payment"
                    options={MODES_OF_PAYMENT.map((mode) => ({ value: mode, label: mode }))}
                    value={form.mode_of_payment}
                    onChange={(value) => update('mode_of_payment', value)}
                  />

                  <div>
                    <CustomDatePicker
                      label="Start date"
                      value={form.pay_period_start}
                      onChange={(value) => update('pay_period_start', value)}
                    />
                    {fieldError('pay_period_start') && (
                      <p className="mt-1 text-[11px] font-medium text-negative">
                        {fieldError('pay_period_start')}
                      </p>
                    )}
                  </div>

                  <div>
                    <CustomDatePicker
                      label="End date"
                      value={form.pay_period_end}
                      onChange={(value) => update('pay_period_end', value)}
                    />
                    {fieldError('pay_period_end') && (
                      <p className="mt-1 text-[11px] font-medium text-negative">
                        {fieldError('pay_period_end')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Rate basis — makes it obvious what the figures are computed from */}
                {(rates.daily > 0 || rates.hourly > 0) && (
                  <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-accent-soft px-4 py-2.5 text-xs">
                    <span className="text-accent-foreground">
                      Daily rate <strong className="tabular-nums">{peso(rates.daily)}</strong>
                    </span>
                    <span className="text-accent-foreground">
                      Hourly rate <strong className="tabular-nums">{peso(rates.hourly)}</strong>
                    </span>
                    {isEditing && (
                      <span className="text-accent-foreground/80">
                        (rate this period was processed at)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Attendance */}
              <div className="panel bg-accent-soft/40 p-5">
                <SectionHeader icon={Clock} title="Attendance & basic time" />
                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-2">
                    <DayHourInput
                      label="Total time worked"
                      dayValue={form.total_days_worked}
                      onDayChange={(value) => update('total_days_worked', value)}
                      hourValue={form.total_hours_worked}
                      onHourChange={(value) => update('total_hours_worked', value)}
                    />
                    {fieldError('total_days_worked') && (
                      <p className="mt-1 text-[11px] font-medium text-negative">
                        {fieldError('total_days_worked')}
                      </p>
                    )}
                  </div>
                  <NumberInput
                    label="Late (minutes)"
                    value={form.total_late_minutes}
                    onChange={(value) => update('total_late_minutes', value)}
                    error={fieldError('total_late_minutes')}
                  />
                </div>
              </div>

              {/* Premiums */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="panel p-5">
                  <SectionHeader icon={Calendar} title="Holidays (days & hours)" />
                  <div className="space-y-3">
                    <DayHourInput
                      label={`Sunday / rest day (${percent(PAYROLL_RATES.SUNDAY_REST_DAY)})`}
                      dayValue={form.sunday_rest_day_days}
                      onDayChange={(value) => update('sunday_rest_day_days', value)}
                      hourValue={form.sunday_rest_day_hours}
                      onHourChange={(value) => update('sunday_rest_day_hours', value)}
                    />
                    <DayHourInput
                      label={`Special day (${percent(PAYROLL_RATES.SPECIAL_DAY)})`}
                      dayValue={form.special_day_days}
                      onDayChange={(value) => update('special_day_days', value)}
                      hourValue={form.special_day_hours}
                      onHourChange={(value) => update('special_day_hours', value)}
                    />
                    <DayHourInput
                      label={`Special day on rest day (${percent(PAYROLL_RATES.SPECIAL_DAY_REST_DAY)})`}
                      dayValue={form.special_day_rest_day_days}
                      onDayChange={(value) => update('special_day_rest_day_days', value)}
                      hourValue={form.special_day_rest_day_hours}
                      onHourChange={(value) => update('special_day_rest_day_hours', value)}
                    />
                    <DayHourInput
                      label={`Regular holiday (${percent(PAYROLL_RATES.REGULAR_HOLIDAY)})`}
                      dayValue={form.regular_holiday_days}
                      onDayChange={(value) => update('regular_holiday_days', value)}
                      hourValue={form.regular_holiday_hours}
                      onHourChange={(value) => update('regular_holiday_hours', value)}
                    />
                    <DayHourInput
                      label={`Reg. holiday on rest day (${percent(PAYROLL_RATES.REGULAR_HOLIDAY_REST_DAY)})`}
                      dayValue={form.regular_holiday_rest_day_days}
                      onDayChange={(value) => update('regular_holiday_rest_day_days', value)}
                      hourValue={form.regular_holiday_rest_day_hours}
                      onHourChange={(value) => update('regular_holiday_rest_day_hours', value)}
                    />
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="panel p-5">
                    <SectionHeader icon={Clock} title="Night differential" />
                    <div className="space-y-3">
                      <DayHourInput
                        label={`Ordinary (${percent(PAYROLL_RATES.ND_ORDINARY)})`}
                        dayValue={form.nd_ordinary_days}
                        onDayChange={(value) => update('nd_ordinary_days', value)}
                        hourValue={form.nd_ordinary_hours}
                        onHourChange={(value) => update('nd_ordinary_hours', value)}
                      />
                      <DayHourInput
                        label={`Rest / special (${percent(PAYROLL_RATES.ND_REST_SPECIAL)})`}
                        dayValue={form.nd_rest_special_days}
                        onDayChange={(value) => update('nd_rest_special_days', value)}
                        hourValue={form.nd_rest_special_hours}
                        onHourChange={(value) => update('nd_rest_special_hours', value)}
                      />
                      <DayHourInput
                        label={`Regular holiday (${percent(PAYROLL_RATES.ND_REGULAR_HOLIDAY)})`}
                        dayValue={form.nd_regular_holiday_days}
                        onDayChange={(value) => update('nd_regular_holiday_days', value)}
                        hourValue={form.nd_regular_holiday_hours}
                        onHourChange={(value) => update('nd_regular_holiday_hours', value)}
                      />
                    </div>
                  </div>

                  <div className="panel p-5">
                    <SectionHeader icon={Clock} title="Overtime (hours)" />
                    <div className="grid grid-cols-2 gap-3">
                      <NumberInput
                        label={`Regular OT (${percent(PAYROLL_RATES.OT_REGULAR)})`}
                        value={form.ot_regular_hours}
                        onChange={(value) => update('ot_regular_hours', value)}
                      />
                      <NumberInput
                        label={`Rest day OT (${percent(PAYROLL_RATES.OT_REST_DAY)})`}
                        value={form.ot_rest_day_hours}
                        onChange={(value) => update('ot_rest_day_hours', value)}
                      />
                      <NumberInput
                        label={`Special day OT (${percent(PAYROLL_RATES.OT_SPECIAL_DAY)})`}
                        value={form.ot_special_day_hours}
                        onChange={(value) => update('ot_special_day_hours', value)}
                      />
                      <NumberInput
                        label={`Special / rest OT (${percent(PAYROLL_RATES.OT_SPECIAL_REST_DAY)})`}
                        value={form.ot_special_rest_day_hours}
                        onChange={(value) => update('ot_special_rest_day_hours', value)}
                      />
                      <NumberInput
                        label={`Reg. holiday OT (${percent(PAYROLL_RATES.OT_REGULAR_HOLIDAY)})`}
                        value={form.ot_regular_holiday_hours}
                        onChange={(value) => update('ot_regular_holiday_hours', value)}
                        className="col-span-2"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Earnings & deductions */}
            <div className="space-y-6 xl:col-span-4">
              <div className="panel bg-positive-soft/50 p-5">
                <SectionHeader icon={Banknote} title="Additional earnings" />
                <div className="space-y-3">
                  <NumberInput
                    label="Allowance"
                    value={form.allowance_amount}
                    onChange={(value) => update('allowance_amount', value)}
                  />
                  <TextInput
                    label="Allowance remarks"
                    value={form.allowance_remarks}
                    onChange={(value) => update('allowance_remarks', value)}
                    placeholder="e.g. Rice subsidy"
                  />

                  <div className="my-2 border-t border-line" />

                  <NumberInput
                    label="ECOLA"
                    value={form.ecola}
                    onChange={(value) => update('ecola', value)}
                  />
                  <NumberInput
                    label="Adjustment 1 (may be negative)"
                    value={form.adjustment_1}
                    onChange={(value) => update('adjustment_1', value)}
                  />
                  <NumberInput
                    label="Adjustment 2 (may be negative)"
                    value={form.adjustment_2}
                    onChange={(value) => update('adjustment_2', value)}
                  />
                </div>
              </div>

              <div className="panel bg-negative-soft/50 p-5">
                <SectionHeader icon={Wallet} title="Deductions" />

                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase text-negative">
                      Government shares
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      <NumberInput
                        label="SSS (EE)"
                        value={form.sss_deduction}
                        onChange={(value) => update('sss_deduction', value)}
                      />
                      <NumberInput
                        label="SSS (ER)"
                        value={employerShare(
                          form.sss_deduction,
                          PAYROLL_RATES.EMPLOYER_SHARE_SSS,
                        )}
                        readOnly
                        onChange={() => {}}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <NumberInput
                        label="PhilHealth (EE)"
                        value={form.philhealth_deduction}
                        onChange={(value) => update('philhealth_deduction', value)}
                      />
                      <NumberInput
                        label="PhilHealth (ER)"
                        value={employerShare(
                          form.philhealth_deduction,
                          PAYROLL_RATES.EMPLOYER_SHARE_PHILHEALTH,
                        )}
                        readOnly
                        onChange={() => {}}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <NumberInput
                        label="Pag-IBIG (EE)"
                        value={form.pagibig_deduction}
                        onChange={(value) => update('pagibig_deduction', value)}
                      />
                      <NumberInput
                        label="Pag-IBIG (ER)"
                        value={employerShare(
                          form.pagibig_deduction,
                          PAYROLL_RATES.EMPLOYER_SHARE_PAGIBIG,
                        )}
                        readOnly
                        onChange={() => {}}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
                    <NumberInput
                      label="G-Bond"
                      value={form.gbond_deduction}
                      onChange={(value) => update('gbond_deduction', value)}
                    />
                    <NumberInput
                      label="Proc. fee"
                      value={form.proc_fee_deduction}
                      onChange={(value) => update('proc_fee_deduction', value)}
                    />
                    <NumberInput
                      label="Uniform"
                      value={form.uniform_deduction}
                      onChange={(value) => update('uniform_deduction', value)}
                    />
                  </div>

                  <div className="border-t border-line pt-3">
                    <p className="mb-2 text-[10px] font-bold uppercase text-negative">Loans</p>
                    <div className="grid grid-cols-2 gap-3">
                      <NumberInput
                        label="SSS loan"
                        value={form.sss_loan_deduction}
                        onChange={(value) => update('sss_loan_deduction', value)}
                      />
                      <NumberInput
                        label="Pag-IBIG loan"
                        value={form.pagibig_loan_deduction}
                        onChange={(value) => update('pagibig_loan_deduction', value)}
                      />
                      <NumberInput
                        label="SSS calamity"
                        value={form.sss_calamity_loan_deduction}
                        onChange={(value) => update('sss_calamity_loan_deduction', value)}
                      />
                      <NumberInput
                        label="Pag-IBIG calamity"
                        value={form.pagibig_calamity_loan_deduction}
                        onChange={(value) => update('pagibig_calamity_loan_deduction', value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-line pt-3">
                    <NumberInput
                      label="Other deductions"
                      value={form.others_deduction}
                      onChange={(value) => update('others_deduction', value)}
                    />
                    <TextInput
                      label="Remarks"
                      value={form.others_deduction_remarks}
                      onChange={(value) => update('others_deduction_remarks', value)}
                      placeholder="Remarks for others…"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer — live preview */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t border-line bg-card p-4 shadow-lg">
          <div className="flex gap-8">
            <div>
              <span className="eyebrow block">Gross pay</span>
              <span className="text-lg font-bold tabular-nums text-positive">
                {peso(preview.gross)}
              </span>
            </div>
            <div>
              <span className="eyebrow block">Deductions</span>
              <span className="text-lg font-bold tabular-nums text-negative">
                {peso(preview.deductions)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <span className="eyebrow block">Net pay</span>
              <span
                className={`text-2xl font-bold tabular-nums ${
                  preview.net < 0 ? 'text-negative' : 'text-accent'
                }`}
              >
                {peso(preview.net)}
              </span>
            </div>

            {isQueued && (
              <button
                onClick={queue.onSkip}
                disabled={isLoading}
                className="h-12 rounded-lg border border-line px-5 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60"
              >
                Skip
              </button>
            )}

            <button
              onClick={handleSubmit}
              disabled={isLoading || !canSubmit}
              className="flex h-12 items-center gap-2 rounded-lg bg-primary px-8 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isQueued
                ? queue.position < queue.total
                  ? 'Save & next'
                  : 'Save & finish'
                : isEditing
                  ? 'Update payroll'
                  : 'Process payroll'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

/* ========================================================================== */
/* View payroll                                                               */
/* ========================================================================== */

const DEDUCTION_ROWS = [
  ['late_deduction', 'Late deduction'],
  ['sss_deduction', 'SSS'],
  ['philhealth_deduction', 'PhilHealth'],
  ['pagibig_deduction', 'Pag-IBIG'],
  ['gbond_deduction', 'G-Bond'],
  ['uniform_deduction', 'Uniform'],
  ['proc_fee_deduction', 'Processing fee'],
  ['sss_loan_deduction', 'SSS loan'],
  ['pagibig_loan_deduction', 'Pag-IBIG loan'],
  ['sss_calamity_loan_deduction', 'SSS calamity loan'],
  ['pagibig_calamity_loan_deduction', 'Pag-IBIG calamity loan'],
]

export function ViewPayrollModal({ isOpen, onClose, payroll }) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !payroll) return null

  const net = toNumber(payroll.net_pay)

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18 }}
        role="dialog"
        aria-modal="true"
        className="form-solid flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
      >
        <div className="shrink-0 bg-rail p-6 text-rail-foreground">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold">{payroll.employee_name}</h2>
              <p className="truncate text-sm text-rail-muted">
                {payroll.position}
                {payroll.id_number ? ` · ${payroll.id_number}` : ''}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="rounded-md p-1.5 text-rail-muted transition-colors hover:bg-rail-hover hover:text-rail-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 flex justify-between text-xs text-rail-muted">
            <span>
              {shortDate(payroll.pay_period_start)} to {shortDate(payroll.pay_period_end)}
            </span>
            <span>Record #{payroll.id}</span>
          </div>
        </div>

        <div className="scroll-slim min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
          <div>
            <h3 className="mb-3 border-b border-positive/20 pb-1 text-xs font-bold uppercase tracking-wider text-positive">
              Earnings
            </h3>
            <div>
              <DetailRow
                label="Basic salary"
                subLabel={`${payroll.total_days_worked} day(s), ${payroll.total_hours_worked} hour(s)`}
                value={toNumber(payroll.basic_salary)}
              />
              {toNumber(payroll.holiday_pay) > 0 && (
                <DetailRow label="Holiday & premiums" value={toNumber(payroll.holiday_pay)} />
              )}
              {toNumber(payroll.night_diff_pay) > 0 && (
                <DetailRow label="Night differential" value={toNumber(payroll.night_diff_pay)} />
              )}
              {toNumber(payroll.overtime_pay) > 0 && (
                <DetailRow label="Overtime pay" value={toNumber(payroll.overtime_pay)} />
              )}
              {toNumber(payroll.allowance_amount) > 0 && (
                <DetailRow
                  label="Allowance"
                  subLabel={payroll.allowance_remarks}
                  value={toNumber(payroll.allowance_amount)}
                />
              )}
              {toNumber(payroll.ecola) > 0 && (
                <DetailRow label="ECOLA" value={toNumber(payroll.ecola)} />
              )}
              {toNumber(payroll.adjustment_1) !== 0 && (
                <DetailRow label="Adjustment 1" value={toNumber(payroll.adjustment_1)} />
              )}
              {toNumber(payroll.adjustment_2) !== 0 && (
                <DetailRow label="Adjustment 2" value={toNumber(payroll.adjustment_2)} />
              )}

              <div className="mt-2 border-t border-line pt-2">
                <DetailRow label="Total gross pay" value={toNumber(payroll.gross_pay)} isBold />
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 border-b border-negative/20 pb-1 text-xs font-bold uppercase tracking-wider text-negative">
              Deductions
            </h3>
            <div>
              {DEDUCTION_ROWS.map(([field, label]) =>
                toNumber(payroll[field]) > 0 ? (
                  <DetailRow
                    key={field}
                    label={label}
                    value={toNumber(payroll[field])}
                    isDeduction
                  />
                ) : null,
              )}
              {toNumber(payroll.others_deduction) > 0 && (
                <DetailRow
                  label="Others"
                  subLabel={payroll.others_deduction_remarks}
                  value={toNumber(payroll.others_deduction)}
                  isDeduction
                />
              )}

              <div className="mt-2 border-t border-line pt-2">
                <DetailRow
                  label="Total deductions"
                  value={toNumber(payroll.total_deductions)}
                  isDeduction
                  isBold
                />
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 border-b border-line pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Employer shares
            </h3>
            <p className="mb-2 text-[11px] leading-snug text-subtle">
              An employer cost, not deducted from the employee.
            </p>
            <div>
              <DetailRow label="SSS" value={toNumber(payroll.sss_employer_share)} />
              <DetailRow label="PhilHealth" value={toNumber(payroll.philhealth_employer_share)} />
              <DetailRow label="Pag-IBIG" value={toNumber(payroll.pagibig_employer_share)} />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-line bg-muted/50 p-6">
          <div>
            <span className="eyebrow block">Payment method</span>
            <span className="mt-1 inline-block rounded-full bg-card px-3 py-1 text-xs font-bold ring-1 ring-inset ring-line">
              {payroll.mode_of_payment || 'N/A'}
            </span>
          </div>
          <div className="text-right">
            <span className="eyebrow block">Net pay</span>
            <span
              className={`text-3xl font-bold tabular-nums ${
                net < 0 ? 'text-negative' : 'text-foreground'
              }`}
            >
              {peso(net)}
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
