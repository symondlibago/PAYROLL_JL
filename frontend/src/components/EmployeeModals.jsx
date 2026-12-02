import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Building2,
  CreditCard,
  Hash,
  Loader2,
  MapPin,
  Phone,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { PAYROLL_RATES } from '@/lib/payrollRates'
import { toDateInput } from '@/lib/format'
import { Combobox } from './Combobox'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'
import { ErrorSummary } from './Feedback'

const BLANK_FORM = {
  id_number: '',
  name: '',
  position: '',
  age: '',
  birthday: '',
  phone_number: '',
  address: '',
  group: '',
  date_started: '',
  year_started: '',
  status: 'Office',
  rate: '',
  monthly_rate: '',
  sss: '',
  philhealth: '',
  pagibig: '',
  tin: '',
  client_name: '',
  department_location: '',
  bank_account_number: '',
  bank_type: '',
}

/** Only these keys are ever sent — never computed fields like hourly_rate. */
const SUBMITTABLE_FIELDS = Object.keys(BLANK_FORM)

const INPUT_CLASS =
  'w-full rounded-lg border border-line bg-input px-3 py-2.5 text-sm transition-colors ' +
  'placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'

function SectionHeader({ title, icon: Icon }) {
  return (
    <div className="col-span-full mt-2 flex items-center gap-2 border-b border-line pb-2 first:mt-0">
      <Icon className="h-4 w-4 text-accent" />
      <h3 className="text-xs font-bold uppercase tracking-[0.12em]">{title}</h3>
    </div>
  )
}

function Field({ label, htmlFor, error, children, required }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="eyebrow block">
        {label}
        {required && <span className="ml-0.5 text-negative">*</span>}
      </label>
      {children}
      {error && <p className="text-[11px] font-medium text-negative">{error}</p>}
    </div>
  )
}

/**
 * @param {object}   props
 * @param {string[]} props.clientOptions     Client names already in use.
 * @param {string[]} props.locationOptions   Departments / locations already in use.
 */
export function AddEmployeeModal({
  isOpen,
  onClose,
  onSaved,
  employeeData = null,
  clientOptions = [],
  locationOptions = [],
}) {
  const isEditing = Boolean(employeeData)

  const [form, setForm] = useState(BLANK_FORM)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!isOpen) return

    setError(null)

    if (employeeData) {
      // Only pull across the fields this form owns, and normalise the dates the
      // API returns so the date inputs can read them.
      const next = { ...BLANK_FORM }
      for (const field of SUBMITTABLE_FIELDS) {
        next[field] = employeeData[field] ?? ''
      }
      next.birthday = toDateInput(employeeData.birthday)
      next.date_started = toDateInput(employeeData.date_started)
      setForm(next)
    } else {
      setForm(BLANK_FORM)
    }
  }, [isOpen, employeeData])

  // Lock background scrolling while the modal is open.
  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setIsSubmitting(true)
    setError(null)

    // Send null rather than '' for blanks, so nullable columns stay null.
    const payload = Object.fromEntries(
      SUBMITTABLE_FIELDS.map((field) => [field, form[field] === '' ? null : form[field]]),
    )

    try {
      if (isEditing) {
        await api.updateEmployee(employeeData.id, payload)
      } else {
        await api.createEmployee(payload)
      }

      onSaved?.(isEditing ? `${form.name} was updated.` : `${form.name} was added.`)
      onClose()
    } catch (caught) {
      // Previously this branch did nothing at all: a rejected save looked
      // exactly like a successful one.
      setError(caught)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  const fieldError = (field) => error?.fieldError?.(field) ?? null

  const hourlyRate = form.rate
    ? (Number.parseFloat(form.rate) / PAYROLL_RATES.HOURS_PER_DAY).toFixed(2)
    : '0.00'

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        role="dialog"
        aria-modal="true"
        className="form-solid flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-rail px-6 py-4">
          <div>
            <h2 className="font-semibold text-rail-foreground">
              {isEditing ? 'Edit employee' : 'Add employee'}
            </h2>
            <p className="text-xs text-rail-muted">
              Fields marked <span className="text-negative">*</span> are required.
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

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="scroll-slim min-h-0 flex-1 overflow-y-auto p-6">
            {error && (
              <div className="mb-5">
                <ErrorSummary error={error} />
              </div>
            )}

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-3">
              <SectionHeader title="Personal details" icon={User} />

              <Field label="ID number" htmlFor="id_number" error={fieldError('id_number')}>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                  <input
                    id="id_number"
                    value={form.id_number}
                    onChange={(event) => update('id_number', event.target.value)}
                    placeholder="EMP-001"
                    className={`${INPUT_CLASS} pl-10`}
                  />
                </div>
              </Field>

              <Field label="Full name" htmlFor="name" required error={fieldError('name')}>
                <input
                  id="name"
                  required
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                  placeholder="Juan Dela Cruz"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="Work status" required error={fieldError('status')}>
                <SearchableSelect
                  options={[
                    { label: 'Office based', value: 'Office' },
                    { label: 'Site based', value: 'Site' },
                  ]}
                  value={form.status}
                  onChange={(value) => update('status', value)}
                />
              </Field>

              <Field label="Position" htmlFor="position" required error={fieldError('position')}>
                <input
                  id="position"
                  required
                  value={form.position}
                  onChange={(event) => update('position', event.target.value)}
                  placeholder="Accountant"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="Group / team" htmlFor="group" error={fieldError('group')}>
                <div className="relative">
                  <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                  <input
                    id="group"
                    value={form.group}
                    onChange={(event) => update('group', event.target.value)}
                    placeholder="Group A"
                    className={`${INPUT_CLASS} pl-10`}
                  />
                </div>
              </Field>

              <Field label="Birthday" error={fieldError('birthday')}>
                <CustomDatePicker
                  value={form.birthday}
                  onChange={(value) => update('birthday', value)}
                />
              </Field>

              <Field label="Age" htmlFor="age" error={fieldError('age')}>
                <input
                  id="age"
                  type="number"
                  min="15"
                  max="100"
                  value={form.age}
                  onChange={(event) => update('age', event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="Phone number" htmlFor="phone_number" error={fieldError('phone_number')}>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                  <input
                    id="phone_number"
                    value={form.phone_number}
                    onChange={(event) => update('phone_number', event.target.value)}
                    placeholder="09XXXXXXXXX"
                    className={`${INPUT_CLASS} pl-10`}
                  />
                </div>
              </Field>

              <Field label="Date started" error={fieldError('date_started')}>
                <CustomDatePicker
                  value={form.date_started}
                  onChange={(value) => update('date_started', value)}
                />
              </Field>

              <div className="col-span-full">
                <Field label="Address" htmlFor="address" error={fieldError('address')}>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-subtle" />
                    <textarea
                      id="address"
                      rows={2}
                      value={form.address}
                      onChange={(event) => update('address', event.target.value)}
                      placeholder="Street, city, province…"
                      className={`${INPUT_CLASS} pl-10`}
                    />
                  </div>
                </Field>
              </div>

              <SectionHeader title="Project assignment" icon={Building2} />

              {/* Both suggest values already used by other employees — type to
                  filter, Enter to accept — but a brand new client or location
                  is still saved exactly as typed. */}
              <Field
                label="Client name"
                htmlFor="client_name"
                hint="Type to search existing clients, or enter a new one."
                error={fieldError('client_name')}
              >
                <Combobox
                  id="client_name"
                  value={form.client_name}
                  onChange={(next) => update('client_name', next)}
                  options={clientOptions}
                  placeholder="e.g. Pizza Hut"
                  inputClassName={`${INPUT_CLASS} pr-9`}
                />
              </Field>

              <Field
                label="Department / location"
                htmlFor="department_location"
                hint="Type to search existing locations, or enter a new one."
                error={fieldError('department_location')}
              >
                <Combobox
                  id="department_location"
                  value={form.department_location}
                  onChange={(next) => update('department_location', next)}
                  options={locationOptions}
                  placeholder="e.g. Operations"
                  inputClassName={`${INPUT_CLASS} pr-9`}
                />
              </Field>

              <SectionHeader title="Pay & government IDs" icon={Wallet} />

              <Field label="Daily rate (₱)" htmlFor="rate" required error={fieldError('rate')}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                    ₱
                  </span>
                  <input
                    id="rate"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.rate}
                    onChange={(event) => update('rate', event.target.value)}
                    placeholder="0.00"
                    className={`${INPUT_CLASS} pl-8 font-semibold`}
                  />
                </div>
              </Field>

              <Field label={`Hourly rate (rate ÷ ${PAYROLL_RATES.HOURS_PER_DAY})`}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-subtle">
                    ₱
                  </span>
                  <input
                    readOnly
                    disabled
                    value={hourlyRate}
                    title="Calculated from the daily rate by the server"
                    className="w-full cursor-not-allowed rounded-lg border border-line bg-muted py-2.5 pl-8 pr-3 text-sm font-semibold text-muted-foreground"
                  />
                </div>
              </Field>

              <Field label="Monthly rate (₱)" htmlFor="monthly_rate" error={fieldError('monthly_rate')}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                    ₱
                  </span>
                  <input
                    id="monthly_rate"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.monthly_rate}
                    onChange={(event) => update('monthly_rate', event.target.value)}
                    placeholder="0.00"
                    className={`${INPUT_CLASS} pl-8 font-semibold`}
                  />
                </div>
              </Field>

              <Field label="SSS no." htmlFor="sss" error={fieldError('sss')}>
                <input
                  id="sss"
                  value={form.sss}
                  onChange={(event) => update('sss', event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="PhilHealth no." htmlFor="philhealth" error={fieldError('philhealth')}>
                <input
                  id="philhealth"
                  value={form.philhealth}
                  onChange={(event) => update('philhealth', event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="Pag-IBIG no." htmlFor="pagibig" error={fieldError('pagibig')}>
                <input
                  id="pagibig"
                  value={form.pagibig}
                  onChange={(event) => update('pagibig', event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="TIN" htmlFor="tin" error={fieldError('tin')}>
                <input
                  id="tin"
                  value={form.tin}
                  onChange={(event) => update('tin', event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <SectionHeader title="Banking" icon={CreditCard} />

              <Field label="Bank" error={fieldError('bank_type')}>
                <SearchableSelect
                  options={[
                    { label: 'AUB', value: 'AUB' },
                    { label: 'EAST WEST', value: 'EAST WEST' },
                    { label: 'Cash', value: 'Cash' },
                    { label: 'Palawan', value: 'Palawan' },
                  ]}
                  value={form.bank_type}
                  onChange={(value) => update('bank_type', value)}
                  placeholder="Select bank…"
                />
              </Field>

              <Field
                label="Bank account number"
                htmlFor="bank_account_number"
                error={fieldError('bank_account_number')}
              >
                <input
                  id="bank_account_number"
                  value={form.bank_account_number}
                  onChange={(event) => update('bank_account_number', event.target.value)}
                  placeholder="0000-0000-0000"
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 gap-3 border-t border-line bg-muted/50 p-5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 rounded-lg border border-line bg-card px-4 py-3 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60"
            >
              Discard
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !form.name || !form.position || !form.rate}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? 'Save changes' : 'Add employee'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}
