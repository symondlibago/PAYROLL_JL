import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Briefcase,
  Building2,
  ChevronDown,
  CreditCard,
  Download,
  Edit,
  Eye,
  FileText,
  CalendarCheck,
  Filter,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { dateRange, initials, peso, pesoCompact, toNumber } from '@/lib/format'
import { MODES_OF_PAYMENT, STATUS_VALUES, statusMeta } from '@/lib/payrollStatus'
import { PERMISSIONS } from '@/lib/permissions'
import { BulkPayrollSetup } from './BulkPayrollSetup'
import { ClosePeriodModal } from './ClosePeriodModal'
import { CustomDatePicker } from './CustomInputs'
import { ConfirmDialog, Toast } from './Feedback'
import { ProcessPayrollModal, ViewPayrollModal } from './PayrollModals'
import { ExportPayrollModal } from './ExportPayrollModal'

const ALL_STATUSES = 'All Status'

/**
 * Report generators, loaded on demand.
 *
 * jspdf + jspdf-autotable + xlsx come to roughly 700 kB minified. Importing
 * them at the top of this file put all of that on the critical path for every
 * visit to the payroll screen, including for people who never export anything.
 * Loading them when Generate is pressed costs a moment on first export and
 * nothing the rest of the time.
 */
const REPORT_GENERATORS = {
  payroll_sheet: {
    label: 'Payroll Sheet (PDF)',
    load: () => import('./PayrollSheetPDF').then((module) => module.generatePayrollPDF),
  },
  payroll_sheet_excel: {
    label: 'Payroll Sheet (Excel)',
    load: () => import('./PayrollSheetExcel').then((module) => module.generatePayrollExcel),
  },
  deduction_schedule: {
    label: 'Deduction Schedule',
    load: () => import('./DeductionSchedulePDF').then((module) => module.generateDeductionPDF),
  },
  contributions: {
    label: 'Contributions Report',
    load: () => import('./ContributionsPDF').then((module) => module.generateContributionsPDF),
  },
  payslip: {
    label: 'Employee Payslips',
    load: () => import('./EmployeePayslipPDF').then((module) => module.generatePayslipPDF),
  },
}

/**
 * Flatten the eager-loaded employee relation onto the payroll row.
 *
 * The report generators read `id_number`, `sss_no`, `philhealth_no` and
 * `pagibig_no` off each row, and the filters read client/department/bank, so the
 * shape they expect is preserved exactly.
 *
 * This used to be done by downloading every employee and building a Map in the
 * browser; the API now sends the handful of employee columns the payroll screen
 * needs alongside each record.
 */
const decorate = (payroll) => {
  const employee = payroll.employee ?? {}

  return {
    ...payroll,
    client_name: employee.client_name || 'N/A',
    department_location: employee.department_location || 'N/A',
    bank_type: payroll.mode_of_payment || employee.bank_type || 'Cash',
    id_number: employee.id_number || payroll.employee_code || '',
    sss_no: employee.sss || '',
    philhealth_no: employee.philhealth || '',
    pagibig_no: employee.pagibig || '',
    tin_no: employee.tin || '',
  }
}

/* -------------------------------------------------------------------------- */

function FilterDropdown({ label, value, options, onChange, icon: Icon }) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  const filtered = options.filter((option) =>
    String(option).toLowerCase().includes(searchTerm.toLowerCase()),
  )

  return (
    <div className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen((previous) => !previous)}
        className="flex h-[38px] w-full items-center justify-between gap-2 rounded-lg border border-line bg-input px-3 text-sm font-medium transition-colors hover:bg-muted"
      >
        <span className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="h-4 w-4 shrink-0 text-subtle" />}
          <span className="truncate">{value || label}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-subtle transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="scroll-slim absolute left-0 top-full z-20 mt-2 max-h-60 w-full min-w-full max-w-[320px] overflow-y-auto rounded-lg border border-line bg-card shadow-xl"
            >
              <div className="sticky top-0 z-30 border-b border-line bg-card p-2">
                <input
                  autoFocus
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search…"
                  className="w-full rounded-md border border-line bg-muted px-2 py-1.5 text-xs focus:border-primary focus:outline-none"
                />
              </div>

              {filtered.length > 0 ? (
                filtered.map((option) => (
                  <button
                    type="button"
                    key={option}
                    onClick={() => {
                      onChange(option)
                      setIsOpen(false)
                      setSearchTerm('')
                    }}
                    className="w-full whitespace-nowrap px-4 py-2.5 text-left text-sm transition-colors hover:bg-accent-soft hover:text-accent-foreground"
                  >
                    {option}
                  </button>
                ))
              ) : (
                <p className="px-4 py-3 text-center text-xs text-subtle">No results</p>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function StatusCell({ payroll, canEdit, onUpdate }) {
  const [isOpen, setIsOpen] = useState(false)
  const meta = statusMeta(payroll.status)

  // A record in a closed period is final — its status is read-only too.
  if (!canEdit || payroll.locked_at) {
    return (
      <span
        className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${meta.chip}`}
      >
        {payroll.status}
      </span>
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          setIsOpen((previous) => !previous)
        }}
        className={`mx-auto flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition-all hover:brightness-95 ${meta.chip}`}
      >
        {payroll.status}
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14 }}
              className="absolute right-0 top-full z-50 mt-2 w-36 overflow-hidden rounded-lg border border-line bg-card shadow-xl"
            >
              {STATUS_VALUES.map((status) => (
                <button
                  type="button"
                  key={status}
                  onClick={(event) => {
                    event.stopPropagation()
                    onUpdate(payroll.id, status)
                    setIsOpen(false)
                  }}
                  className={`w-full px-4 py-2.5 text-left text-xs transition-colors hover:bg-muted ${
                    status === payroll.status
                      ? 'bg-accent-soft font-semibold text-accent-foreground'
                      : ''
                  }`}
                >
                  {status}
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function StatsCard({ title, value, icon: Icon, tone }) {
  const tones = {
    positive: 'bg-positive-soft text-positive',
    negative: 'bg-negative-soft text-negative',
    accent: 'bg-accent-soft text-accent-foreground',
    neutral: 'bg-muted text-foreground',
  }

  return (
    <div className="panel p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{title}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

export default function WorkersPayroll() {
  // Opening this page needs `payroll.view`. Processing and editing need
  // `payroll.manage`, and closing a period needs `payroll.close` — three
  // separate ticks, because they are three different jobs.
  const { can } = useAuth()
  const canManage = can(PERMISSIONS.PAYROLL_MANAGE)
  const canClosePeriods = can(PERMISSIONS.PAYROLL_CLOSE)
  // Starting a payroll means picking from the employee list, which is its own
  // ability. Editing an existing record does not — every record carries its own
  // snapshot of the employee — so only the two "start something new" buttons
  // depend on this.
  const canSeeEmployees = can(PERMISSIONS.EMPLOYEES_VIEW)
  const canStartNew = canManage && canSeeEmployees

  const [payrolls, setPayrolls] = useState([])
  const [employees, setEmployees] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState(ALL_STATUSES)
  const [positionFilter, setPositionFilter] = useState('')
  const [clientFilter, setClientFilter] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [bankFilter, setBankFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const [isProcessOpen, setIsProcessOpen] = useState(false)
  const [isViewOpen, setIsViewOpen] = useState(false)
  const [isExportOpen, setIsExportOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [selected, setSelected] = useState(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGeneratingReport, setIsGeneratingReport] = useState(false)
  const [toast, setToast] = useState(null)

  /**
   * Bulk processing queue.
   *
   * `{ period, employees, index, processed, skipped }` — the payroll modal is
   * driven through this list one employee at a time, advancing on each save.
   */
  const [isBulkSetupOpen, setIsBulkSetupOpen] = useState(false)
  const [bulkQueue, setBulkQueue] = useState(null)
  const [isClosePeriodOpen, setIsClosePeriodOpen] = useState(false)

  const load = useCallback(
    async (signal) => {
      setIsLoading(true)
      setLoadError(null)

      try {
        // The employee list is only needed to start a new payroll, and it is a
        // separate ability. Someone granted payroll but not employees still
        // gets this page and its records; asking for the list anyway would turn
        // a missing button into a page that fails to load at all.
        const [payrollResponse, employeeResponse] = await Promise.all([
          api.listPayrolls(undefined, signal),
          canSeeEmployees ? api.listEmployees({ status: 'Office' }, signal) : null,
        ])

        setPayrolls((payrollResponse.data ?? []).map(decorate))
        setEmployees(employeeResponse?.data ?? [])
      } catch (error) {
        if (error.name === 'AbortError') return
        setLoadError(error.message)
      } finally {
        // Not on an abort: React StrictMode aborts the first request in
        // development, and clearing the flag here would render the
        // "could not load" panel for a frame before the real response.
        if (! signal?.aborted) setIsLoading(false)
      }
    },
    [canSeeEmployees],
  )

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  // Filter options come from the records on screen, so they only ever offer
  // values that can actually match something.
  const uniqueValues = useCallback(
    (key) => [...new Set(payrolls.map((payroll) => payroll[key]).filter(Boolean))].sort(),
    [payrolls],
  )

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()

    return payrolls.filter((payroll) => {
      const matchesSearch =
        !term ||
        payroll.employee_name?.toLowerCase().includes(term) ||
        payroll.employee_code?.toLowerCase().includes(term)

      if (!matchesSearch) return false
      if (statusFilter !== ALL_STATUSES && payroll.status !== statusFilter) return false
      if (positionFilter && payroll.position !== positionFilter) return false
      if (clientFilter && payroll.client_name !== clientFilter) return false
      if (departmentFilter && payroll.department_location !== departmentFilter) return false
      if (bankFilter && payroll.bank_type !== bankFilter) return false
      if (fromDate && payroll.pay_period_start < fromDate) return false
      if (toDate && payroll.pay_period_end > toDate) return false

      return true
    })
  }, [
    payrolls,
    searchTerm,
    statusFilter,
    positionFilter,
    clientFilter,
    departmentFilter,
    bankFilter,
    fromDate,
    toDate,
  ])

  // Only this many rows are put in the DOM at once. Payroll records accumulate
  // for every employee every fortnight and are never deleted, so after a year
  // or two an unpaginated table is thousands of rows — which the browser has
  // to build, lay out and keep in memory on every filter keystroke. The totals
  // below are still computed over everything that matched, not over the page.
  const rowsPerPage = 50
  const [page, setPage] = useState(1)

  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage))

  // Narrowing the filter can leave you past the end of the new result set.
  useEffect(() => {
    setPage(1)
  }, [searchTerm, statusFilter, positionFilter, clientFilter, departmentFilter, bankFilter, fromDate, toDate])

  const visible = useMemo(
    () => filtered.slice((page - 1) * rowsPerPage, page * rowsPerPage),
    [filtered, page],
  )

  const stats = useMemo(() => {
    const sum = (field) =>
      filtered.reduce((total, payroll) => total + toNumber(payroll[field]), 0)

    return {
      gross: sum('gross_pay'),
      deductions: sum('total_deductions'),
      net: sum('net_pay'),
      count: filtered.length,
    }
  }, [filtered])

  const hasActiveFilters =
    statusFilter !== ALL_STATUSES ||
    positionFilter ||
    clientFilter ||
    departmentFilter ||
    bankFilter ||
    fromDate ||
    toDate ||
    searchTerm

  const resetFilters = () => {
    setStatusFilter(ALL_STATUSES)
    setPositionFilter('')
    setClientFilter('')
    setDepartmentFilter('')
    setBankFilter('')
    setFromDate('')
    setToDate('')
    setSearchTerm('')
  }

  /* --- Mutations --------------------------------------------------------- */

  const handleStatusUpdate = async (id, status) => {
    // Optimistic, with a rollback if the server refuses.
    const previous = payrolls
    setPayrolls((rows) => rows.map((row) => (row.id === id ? { ...row, status } : row)))

    try {
      // The dedicated status endpoint, so flipping a status does not re-run the
      // whole payroll computation.
      await api.updatePayrollStatus(id, status)
      setToast({ tone: 'success', message: `Status updated to ${status}.` })
    } catch (error) {
      setPayrolls(previous)
      setToast({ tone: 'error', message: error.message })
    }
  }

  const handleProcess = async (formData) => {
    setIsSubmitting(true)

    try {
      if (formData.id) {
        await api.updatePayroll(formData.id, formData)
      } else {
        await api.createPayroll(formData)
      }

      if (bulkQueue) {
        // Stay open and move to the next person rather than closing.
        advanceQueue({ saved: true })
      } else {
        setIsProcessOpen(false)
        setToast({
          tone: 'success',
          message: formData.id ? 'Payroll updated.' : 'Payroll processed.',
        })
        load()
      }

      return { ok: true }
    } catch (error) {
      // Returned to the modal so it can show field-level messages instead of
      // silently staying open.
      return { ok: false, error }
    } finally {
      setIsSubmitting(false)
    }
  }

  /* --- Bulk queue -------------------------------------------------------- */

  const startBulk = ({ period, employees: queued }) => {
    setIsBulkSetupOpen(false)
    setSelected(null)
    setBulkQueue({ period, employees: queued, index: 0, processed: 0, skipped: 0 })
    setIsProcessOpen(true)
  }

  /**
   * Move to the next employee, or finish and report what happened.
   */
  const advanceQueue = ({ saved }) => {
    setBulkQueue((queue) => {
      if (!queue) return null

      const processed = queue.processed + (saved ? 1 : 0)
      const skipped = queue.skipped + (saved ? 0 : 1)
      const nextIndex = queue.index + 1

      if (nextIndex >= queue.employees.length) {
        // Done — close up and refresh the table.
        setIsProcessOpen(false)
        setToast({
          tone: 'success',
          message: `Batch finished: ${processed} processed${skipped > 0 ? `, ${skipped} skipped` : ''}.`,
        })
        load()
        return null
      }

      return { ...queue, index: nextIndex, processed, skipped }
    })
  }

  const cancelBulk = () => {
    const processed = bulkQueue?.processed ?? 0

    setBulkQueue(null)
    setIsProcessOpen(false)

    if (processed > 0) {
      setToast({
        tone: 'success',
        message: `Batch stopped. ${processed} employee(s) were already saved.`,
      })
      load()
    }
  }

  const handleDelete = async () => {
    if (!pendingDelete) return
    setIsSubmitting(true)

    try {
      await api.deletePayroll(pendingDelete.id)
      setPayrolls((rows) => rows.filter((row) => row.id !== pendingDelete.id))
      setPendingDelete(null)
      setToast({ tone: 'success', message: 'Payroll record deleted.' })
    } catch (error) {
      setPendingDelete(null)
      setToast({ tone: 'error', message: error.message })
    } finally {
      setIsSubmitting(false)
    }
  }

  /* --- Export ------------------------------------------------------------ */

  const handleGenerate = async (payPeriod, payDate, reportType) => {
    const { label, load } = REPORT_GENERATORS[reportType] ?? REPORT_GENERATORS.payroll_sheet

    setIsExportOpen(false)
    setIsGeneratingReport(true)

    try {
      const generate = await load()

      generate({
        payrolls: filtered,
        payPeriod,
        payDate,
        coverageFrom: fromDate,
        coverageTo: toDate,
      })

      setToast({ tone: 'success', message: `${label} downloaded.` })
    } catch (error) {
      console.error('Report generation failed:', error)
      setToast({ tone: 'error', message: `Could not generate the ${label}.` })
    } finally {
      setIsGeneratingReport(false)
    }
  }

  /* --- Render ------------------------------------------------------------ */

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Office Payroll</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Salaries, government contributions and payslips.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => setIsExportOpen(true)}
            disabled={filtered.length === 0 || isGeneratingReport}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGeneratingReport ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {isGeneratingReport ? 'Generating…' : 'Export'}
          </button>

          {/* Signing the books off is its own ability: in a small office the
              person who runs payroll is often not the person who closes it. */}
          {canClosePeriods && (
            <button
              onClick={() => setIsClosePeriodOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
            >
              <CalendarCheck className="h-4 w-4" />
              Close period
            </button>
          )}

          {canStartNew && (
            <>
              <button
                onClick={() => setIsBulkSetupOpen(true)}
                disabled={employees.length === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Layers className="h-4 w-4" />
                Bulk process
              </button>

              <button
                onClick={() => {
                  setSelected(null)
                  setIsProcessOpen(true)
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground"
              >
                <Plus className="h-4 w-4" />
                New payroll
              </button>
            </>
          )}
        </div>
      </div>

      {/* Totals for the current filter */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatsCard title="Total gross" value={pesoCompact(stats.gross)} icon={TrendingUp} tone="positive" />
        <StatsCard
          title="Total deductions"
          value={pesoCompact(stats.deductions)}
          icon={TrendingDown}
          tone="negative"
        />
        <StatsCard title="Total net pay" value={pesoCompact(stats.net)} icon={Wallet} tone="accent" />
        <StatsCard title="Records shown" value={stats.count} icon={Users} tone="neutral" />
      </div>

      {/* Filters */}
      <div className="panel relative z-20 space-y-4 p-5">
        <div className="flex flex-col items-end gap-4 lg:flex-row">
          <div className="w-full flex-1 space-y-1.5">
            <label htmlFor="payroll-search" className="eyebrow block">
              Search
            </label>
            <input
              id="payroll-search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Employee name or code…"
              className="h-[38px] w-full rounded-lg border border-line bg-input px-3 text-sm placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="flex w-full gap-2 lg:w-auto">
            <div className="relative z-30 w-full sm:w-40">
              <CustomDatePicker label="From" value={fromDate} onChange={setFromDate} />
            </div>
            <div className="relative z-30 w-full sm:w-40">
              <CustomDatePicker label="To" value={toDate} onChange={setToDate} align="right" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <FilterDropdown
            label="Status"
            value={statusFilter}
            options={[ALL_STATUSES, ...STATUS_VALUES]}
            onChange={setStatusFilter}
            icon={Filter}
          />
          <FilterDropdown
            label="Position"
            value={positionFilter}
            options={uniqueValues('position')}
            onChange={setPositionFilter}
            icon={Briefcase}
          />
          <FilterDropdown
            label="Client"
            value={clientFilter}
            options={uniqueValues('client_name')}
            onChange={setClientFilter}
            icon={Building2}
          />
          <FilterDropdown
            label="Dept/Loc"
            value={departmentFilter}
            options={uniqueValues('department_location')}
            onChange={setDepartmentFilter}
            icon={MapPin}
          />
          <FilterDropdown
            label="Bank"
            value={bankFilter}
            options={MODES_OF_PAYMENT}
            onChange={setBankFilter}
            icon={CreditCard}
          />

          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="h-[38px] w-full rounded-lg border border-negative/20 bg-negative-soft px-4 text-xs font-bold text-negative transition-colors hover:bg-negative hover:text-white"
            >
              Reset all
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="panel relative z-10 overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : loadError ? (
          <div className="px-6 py-16 text-center">
            <AlertTriangle className="mx-auto h-9 w-9 text-negative" />
            <p className="mt-3 text-sm font-medium">Could not load payroll</p>
            <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
            <button
              onClick={() => load()}
              className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-muted/60">
                <tr>
                  <th className="px-5 py-3 eyebrow">Employee</th>
                  <th className="px-5 py-3 eyebrow">Pay period</th>
                  <th className="px-5 py-3 eyebrow text-right">Deductions</th>
                  <th className="px-5 py-3 eyebrow text-right">Net pay</th>
                  <th className="px-5 py-3 eyebrow text-center">Status</th>
                  <th className="px-5 py-3 eyebrow text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.length > 0 ? (
                  visible.map((payroll) => (
                    <tr
                      key={payroll.id}
                      className="group transition-colors hover:bg-accent-soft/40"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-foreground">
                            {initials(payroll.employee_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold">
                              {payroll.employee_name}
                              {payroll.locked_at && (
                                <Lock
                                  className="h-3 w-3 shrink-0 text-muted-foreground"
                                  aria-label="Pay period closed"
                                />
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {payroll.position}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-muted-foreground">
                        {dateRange(payroll.pay_period_start, payroll.pay_period_end)}
                      </td>

                      <td className="px-5 py-3.5 text-right font-medium tabular-nums text-negative">
                        {peso(payroll.total_deductions)}
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <span
                          className={`font-bold tabular-nums ${
                            toNumber(payroll.net_pay) < 0 ? 'text-negative' : 'text-accent'
                          }`}
                        >
                          {peso(payroll.net_pay)}
                        </span>
                      </td>

                      <td className="relative px-5 py-3.5 text-center">
                        <StatusCell
                          payroll={payroll}
                          canEdit={canManage}
                          onUpdate={handleStatusUpdate}
                        />
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex justify-center gap-2 opacity-70 transition-opacity group-hover:opacity-100">
                          <button
                            onClick={() => {
                              setSelected(payroll)
                              setIsViewOpen(true)
                            }}
                            aria-label="View payslip detail"
                            className="rounded-md bg-accent-soft p-2 text-accent-foreground transition-colors hover:bg-accent hover:text-primary-foreground"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {/* A closed period is final, so editing and
                              deleting are not offered — the API refuses them
                              with 423 regardless. */}
                          {canManage && !payroll.locked_at && (
                            <>
                              <button
                                onClick={() => {
                                  setSelected(payroll)
                                  setIsProcessOpen(true)
                                }}
                                aria-label="Edit payroll"
                                className="rounded-md bg-warning-soft p-2 text-warning transition-colors hover:bg-warning hover:text-white"
                              >
                                <Edit className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => setPendingDelete(payroll)}
                                aria-label="Delete payroll"
                                className="rounded-md bg-negative-soft p-2 text-negative transition-colors hover:bg-negative hover:text-white"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-20 text-center">
                      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-muted">
                        <FileText className="h-7 w-7 text-subtle" />
                      </span>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {payrolls.length === 0
                          ? 'No payroll has been processed yet.'
                          : 'No records match these filters.'}
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Only shown once there is more than a page to move through. */}
        {pageCount > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <p className="text-xs text-muted-foreground">
              Showing{' '}
              <span className="font-medium text-foreground">
                {(page - 1) * rowsPerPage + 1}–{Math.min(page * rowsPerPage, filtered.length)}
              </span>{' '}
              of {filtered.length} record(s). Totals above cover all of them.
            </p>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page === 1}
                className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>

              <span className="px-1 text-xs tabular-nums text-muted-foreground">
                Page {page} of {pageCount}
              </span>

              <button
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                disabled={page === pageCount}
                className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <ClosePeriodModal
        isOpen={isClosePeriodOpen}
        onClose={() => setIsClosePeriodOpen(false)}
        onChanged={(message) => {
          setToast({ tone: 'success', message })
          load()
        }}
      />

      <BulkPayrollSetup
        isOpen={isBulkSetupOpen}
        onClose={() => setIsBulkSetupOpen(false)}
        onStart={startBulk}
        employees={employees}
        payrolls={payrolls}
      />

      <ProcessPayrollModal
        isOpen={isProcessOpen}
        onClose={bulkQueue ? cancelBulk : () => setIsProcessOpen(false)}
        onSubmit={handleProcess}
        employees={employees}
        isLoading={isSubmitting}
        initialData={bulkQueue ? null : selected}
        queue={
          bulkQueue
            ? {
                position: bulkQueue.index + 1,
                total: bulkQueue.employees.length,
                employee: bulkQueue.employees[bulkQueue.index],
                period: bulkQueue.period,
                onSkip: () => advanceQueue({ saved: false }),
              }
            : null
        }
      />

      <ViewPayrollModal
        isOpen={isViewOpen}
        onClose={() => setIsViewOpen(false)}
        payroll={selected}
      />

      <ExportPayrollModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        onGenerate={handleGenerate}
        count={filtered.length}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title="Delete this payroll record?"
        description={
          pendingDelete
            ? `The payroll for ${pendingDelete.employee_name} covering ${dateRange(
                pendingDelete.pay_period_start,
                pendingDelete.pay_period_end,
              )} will be permanently removed. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        isBusy={isSubmitting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
