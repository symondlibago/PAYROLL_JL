import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Gift,
  Info,
  Loader2,
  Receipt,
  Search,
} from 'lucide-react'
import { api } from '@/lib/api'
import { peso } from '@/lib/format'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'
import { ErrorSummary, Toast } from './Feedback'

/* -------------------------------------------------------------------------- */
/* Shared                                                                     */
/* -------------------------------------------------------------------------- */

const TABS = [
  {
    key: 'thirteenth',
    label: '13th Month Pay',
    icon: Gift,
    blurb: 'What each person is owed for the year, and when it has to be paid.',
  },
  {
    key: 'deductions',
    label: 'Deductions',
    icon: Receipt,
    blurb: 'Everything taken from each employee — loans, G-Bond, contributions.',
  },
  {
    key: 'clients',
    label: 'Yearly by Client',
    icon: Building2,
    blurb: 'A year of payroll per client, costed including employer shares.',
  },
]

const fieldClass =
  'w-full rounded-lg border border-line bg-input px-3 py-2 text-sm focus:border-primary ' +
  'focus:outline-none focus:ring-2 focus:ring-primary/20'

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="eyebrow mb-1.5 block">{label}</span>
      {children}
    </label>
  )
}

/**
 * The filters use the app's own SearchableSelect rather than a native
 * `<select>`. A native one draws its list with the operating system's own
 * styling — a bright blue highlight on a white panel — which ignores the theme
 * and looks nothing like the rest of the system.
 */

/** Years there is payroll for, newest first. */
function YearSelect({ value, onChange, years }) {
  return (
    <SearchableSelect
      label="Year"
      value={value}
      onChange={(next) => onChange(Number(next))}
      options={years.map((year) => ({ value: year, label: String(year) }))}
    />
  )
}

/**
 * Client or location, with an explicit "all" option.
 *
 * The empty value needs a row of its own: without it there is no way back to
 * "all" once something has been picked.
 */
function ScopeSelect({ label, value, onChange, options, allLabel }) {
  return (
    <SearchableSelect
      label={label}
      value={value}
      onChange={onChange}
      placeholder={allLabel}
      options={[
        { value: '', label: allLabel },
        ...options.map((option) => ({ value: option, label: option })),
      ]}
    />
  )
}

function ExportButtons({ onPdf, onExcel, isBusy, disabled }) {
  return (
    <div className="flex gap-2">
      <button
        onClick={onPdf}
        disabled={disabled || isBusy}
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
        PDF
      </button>
      <button
        onClick={onExcel}
        disabled={disabled || isBusy}
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
      >
        <FileSpreadsheet className="h-4 w-4" />
        Excel
      </button>
    </div>
  )
}

function Empty({ message }) {
  return (
    <div className="panel px-6 py-16 text-center">
      <Download className="mx-auto h-9 w-9 text-subtle" />
      <p className="mt-3 text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

function Busy() {
  return (
    <div className="panel grid place-items-center py-20">
      <Loader2 className="h-7 w-7 animate-spin text-primary" />
    </div>
  )
}

/**
 * Run a report and keep its loading and error state.
 *
 * Every tab does the same three things — fetch on filter change, abort the
 * previous request, surface failures — so they share one hook rather than
 * three copies that drift.
 */
function useReport(fetcher, params, isReady = true) {
  const [data, setData] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)

  // Serialized, so the effect compares by value and not by object identity.
  const key = JSON.stringify(params)

  const load = useCallback(
    async (signal) => {
      if (!isReady) return

      setIsLoading(true)
      setError(null)

      try {
        setData(await fetcher(JSON.parse(key), signal))
      } catch (caught) {
        if (caught.name === 'AbortError') return
        setError(caught)
        setData(null)
      } finally {
        // Not on an abort: React StrictMode aborts the first request in
        // development, and clearing the flag here would render the empty
        // state for a frame before the real response arrives.
        if (! signal?.aborted) setIsLoading(false)
      }
    },
    // `fetcher` is a stable module-level reference in every caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, isReady],
  )

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  return { data, isLoading, error }
}

/* -------------------------------------------------------------------------- */
/* 13th month                                                                 */
/* -------------------------------------------------------------------------- */

function ThirteenthMonth({ options, onExportError }) {
  const [year, setYear] = useState(() => options.years[0] ?? new Date().getFullYear())
  const [client, setClient] = useState('')
  const [department, setDepartment] = useState('')
  const [deductTardiness, setDeductTardiness] = useState(true)
  const [isExporting, setIsExporting] = useState(false)

  const params = useMemo(
    () => ({ year, client, department, deduct_tardiness: deductTardiness ? 1 : 0 }),
    [year, client, department, deductTardiness],
  )

  const { data, isLoading, error } = useReport(api.thirteenthMonth, params)

  const scope = [client, department].filter(Boolean).join(' · ')

  const exportReport = async (kind) => {
    setIsExporting(true)
    try {
      const module = await import('./reports/ThirteenthMonthExport')
      const generate =
        kind === 'pdf'
          ? module.generateThirteenthMonthPDF
          : module.generateThirteenthMonthExcel

      await generate({ rows: data.rows, totals: data.totals, meta: data.meta, scope })
    } catch (caught) {
      onExportError(caught.message || 'Could not build the file.')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* How it is worked out — the formula catches people out, so it is on
          the page rather than in a manual nobody opens. */}
      <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
        <Info className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
        <div className="text-xs leading-relaxed text-accent-foreground">
          <p>
            <strong>Total basic pay earned in the year ÷ 12</strong>, as required by
            Presidential Decree 851. Always ÷ 12 — never by the months actually worked, so
            somebody who started in July gets half a share automatically.
          </p>
          <p className="mt-1.5">
            Overtime, holiday premium, night differential, allowances and ECOLA are excluded by
            law and are not in these figures. Payable on or before{' '}
            <strong>24 December {year}</strong>.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="panel grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <YearSelect value={year} onChange={setYear} years={options.years} />

        <ScopeSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={options.clients}
          allLabel="All clients"
        />

        <ScopeSelect
          label="Location"
          value={department}
          onChange={setDepartment}
          options={options.departments}
          allLabel="All locations"
        />

        <div className="flex items-end">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line p-2.5 text-xs transition-colors hover:bg-muted">
            <input
              type="checkbox"
              checked={deductTardiness}
              onChange={(event) => setDeductTardiness(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-[var(--primary)]"
            />
            <span>
              <span className="block font-medium">Deduct tardiness</span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                You are paid for service rendered, so the stricter reading takes lateness out
                of the basis.
              </span>
            </span>
          </label>
        </div>
      </div>

      {error && <ErrorSummary error={error} />}

      {isLoading ? (
        <Busy />
      ) : !data || data.rows.length === 0 ? (
        <Empty message={`No payroll was processed in ${year}${scope ? ` for ${scope}` : ''}.`} />
      ) : (
        <>
          {/* Totals */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="panel p-4">
              <p className="eyebrow">Total payable</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-accent">
                {peso(data.totals.thirteenth_month)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.totals.employees} employee(s)
              </p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Basic pay earned</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {peso(data.totals.basis)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {deductTardiness
                  ? `After ${peso(data.totals.tardiness)} tardiness`
                  : 'Tardiness not deducted'}
              </p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Needs a closer look</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {data.totals.partial_year + data.totals.taxable}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.totals.partial_year} part-year · {data.totals.taxable} over ₱90,000
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {data.rows.length} employee(s) in {year}
            </p>
            <ExportButtons
              onPdf={() => exportReport('pdf')}
              onExcel={() => exportReport('excel')}
              isBusy={isExporting}
            />
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="border-b border-line bg-muted/60">
                  <tr>
                    <th className="px-4 py-3 eyebrow text-left">Employee</th>
                    <th className="px-4 py-3 eyebrow text-left">Client</th>
                    <th className="px-4 py-3 eyebrow text-right">Months</th>
                    <th className="px-4 py-3 eyebrow text-right">Basic earned</th>
                    {deductTardiness && (
                      <th className="px-4 py-3 eyebrow text-right">Less tardiness</th>
                    )}
                    <th className="px-4 py-3 eyebrow text-right">Basis</th>
                    <th className="px-4 py-3 eyebrow text-right">13th month</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {data.rows.map((row) => (
                    <tr key={row.employee_id} className="transition-colors hover:bg-muted/40">
                      <td className="px-4 py-3">
                        <p className="font-medium">{row.employee_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.employee_code ? `${row.employee_code} · ` : ''}
                          {row.position}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.client_name || '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {row.months_covered}
                        {row.is_partial_year && (
                          <span
                            title="Worked part of the year — this is a proportionate share."
                            className="ml-1 text-warning"
                          >
                            *
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {peso(row.basic_earned)}
                      </td>
                      {deductTardiness && (
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {row.tardiness > 0 ? `−${peso(row.tardiness)}` : '—'}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right tabular-nums">{peso(row.basis)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-accent">
                        {peso(row.thirteenth_month)}
                        {row.is_taxable && (
                          <span
                            title={`₱${row.taxable_excess.toLocaleString()} above the ₱90,000 tax-exempt ceiling.`}
                            className="ml-1 text-negative"
                          >
                            †
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>

                <tfoot className="border-t-2 border-line bg-muted/60 font-semibold">
                  <tr>
                    <td className="px-4 py-3" colSpan={3}>
                      Total
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.basic_earned)}
                    </td>
                    {deductTardiness && (
                      <td className="px-4 py-3 text-right tabular-nums">
                        −{peso(data.totals.tardiness)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.basis)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-accent">
                      {peso(data.totals.thirteenth_month)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="space-y-1 text-xs text-muted-foreground">
            {data.totals.partial_year > 0 && (
              <p>
                <span className="text-warning">*</span> Worked part of the year. The figure is a
                proportionate share, not an error.
              </p>
            )}
            {data.totals.taxable > 0 && (
              <p>
                <span className="text-negative">†</span> Above the ₱90,000 tax-exempt ceiling for
                13th month pay and other benefits. Withholding on the excess is not computed
                here.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Deductions                                                                 */
/* -------------------------------------------------------------------------- */

function Deductions({ options, onExportError }) {
  const thisYear = new Date().getFullYear()

  const [from, setFrom] = useState(`${thisYear}-01-01`)
  const [to, setTo] = useState(`${thisYear}-12-31`)
  const [client, setClient] = useState('')
  const [department, setDepartment] = useState('')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(null)
  const [isExporting, setIsExporting] = useState(false)

  const params = useMemo(() => ({ from, to, client, department }), [from, to, client, department])
  const { data, isLoading, error } = useReport(api.deductionLedger, params)

  // Searching the loaded summary rather than refetching: the whole point of
  // aggregating server-side is that what arrives is small.
  const rows = useMemo(() => {
    if (!data) return []
    const term = search.trim().toLowerCase()
    if (!term) return data.rows

    return data.rows.filter(
      (row) =>
        row.employee_name?.toLowerCase().includes(term) ||
        row.employee_code?.toLowerCase().includes(term),
    )
  }, [data, search])

  /** Only the deduction types anybody actually had taken, so the table fits. */
  const columns = useMemo(() => {
    if (!data) return []
    return data.meta.columns.filter((column) => (data.totals.amounts[column] ?? 0) !== 0)
  }, [data])

  const scope = [client, department].filter(Boolean).join(' · ')

  const exportReport = async (kind) => {
    setIsExporting(true)
    try {
      const module = await import('./reports/DeductionLedgerExport')
      const generate =
        kind === 'pdf'
          ? module.generateDeductionLedgerPDF
          : module.generateDeductionLedgerExcel

      await generate({ rows: data.rows, totals: data.totals, meta: data.meta, scope })
    } catch (caught) {
      onExportError(caught.message || 'Could not build the file.')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
        <Info className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
        <p className="text-xs leading-relaxed text-accent-foreground">
          Everything collected from each employee over the period — SSS, PhilHealth, Pag-IBIG,
          G-Bond, uniform, processing fee and every loan. Open a row to see which pay periods it
          came from and the running total, which is what answers{' '}
          <em>&ldquo;how much of my SSS loan is left?&rdquo;</em> Tardiness is shown separately:
          it lowers net pay but is not money paid toward anything.
        </p>
      </div>

      <div className="panel grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <CustomDatePicker label="From" value={from} onChange={setFrom} />
        <CustomDatePicker label="To" value={to} onChange={setTo} />
        <ScopeSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={options.clients}
          allLabel="All clients"
        />
        <ScopeSelect
          label="Location"
          value={department}
          onChange={setDepartment}
          options={options.departments}
          allLabel="All locations"
        />
        <Field label="Find an employee">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or ID"
              className={`${fieldClass} pl-9`}
            />
          </div>
        </Field>
      </div>

      {error && <ErrorSummary error={error} />}

      {isLoading ? (
        <Busy />
      ) : !data || data.rows.length === 0 ? (
        <Empty message="Nothing was deducted from anybody in this period." />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {rows.length} of {data.rows.length} employee(s) ·{' '}
              <span className="font-semibold text-foreground">{peso(data.totals.total)}</span>{' '}
              collected
            </p>
            <ExportButtons
              onPdf={() => exportReport('pdf')}
              onExcel={() => exportReport('excel')}
              isBusy={isExporting}
            />
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: `${28 + columns.length * 7}rem` }}>
                <thead className="border-b border-line bg-muted/60">
                  <tr>
                    <th className="px-4 py-3 eyebrow text-left">Employee</th>
                    {columns.map((column) => (
                      <th key={column} className="px-3 py-3 eyebrow text-right">
                        {data.meta.labels[column]}
                      </th>
                    ))}
                    <th className="px-4 py-3 eyebrow text-right">Total</th>
                    <th className="w-10 px-2 py-3" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {rows.map((row) => (
                    <DeductionRow
                      key={row.employee_id}
                      row={row}
                      columns={columns}
                      labels={data.meta.labels}
                      range={{ from, to }}
                      isExpanded={expanded === row.employee_id}
                      onToggle={() =>
                        setExpanded(expanded === row.employee_id ? null : row.employee_id)
                      }
                      onExportError={onExportError}
                    />
                  ))}
                </tbody>

                <tfoot className="border-t-2 border-line bg-muted/60 font-semibold">
                  <tr>
                    <td className="px-4 py-3">Total</td>
                    {columns.map((column) => (
                      <td key={column} className="px-3 py-3 text-right tabular-nums">
                        {peso(data.totals.amounts[column])}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right tabular-nums text-accent">
                      {peso(data.totals.total)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Tardiness over the same period: {peso(data.totals.tardiness)}. Including it, total
            taken from pay was {peso(data.totals.total_deductions)}.
          </p>
        </>
      )}
    </div>
  )
}

/** One employee's summary row, expanding into their period-by-period history. */
function DeductionRow({ row, columns, labels, range, isExpanded, onToggle, onExportError }) {
  const [detail, setDetail] = useState(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!isExpanded || detail) return

    const controller = new AbortController()
    setIsLoading(true)

    api
      .employeeDeductions(row.employee_id, range, controller.signal)
      .then(setDetail)
      .catch((error) => {
        if (error.name !== 'AbortError') onExportError(error.message)
      })
      .finally(() => setIsLoading(false))

    return () => controller.abort()
  }, [isExpanded, detail, row.employee_id, range, onExportError])

  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors hover:bg-muted/40 ${
          isExpanded ? 'bg-muted/40' : ''
        }`}
      >
        <td className="px-4 py-3">
          <p className="font-medium">{row.employee_name}</p>
          <p className="text-xs text-muted-foreground">
            {row.client_name || '—'} · {row.periods} period(s)
          </p>
        </td>
        {columns.map((column) => (
          <td key={column} className="px-3 py-3 text-right tabular-nums">
            {row.amounts[column] > 0 ? peso(row.amounts[column]) : '—'}
          </td>
        ))}
        <td className="px-4 py-3 text-right font-semibold tabular-nums">{peso(row.total)}</td>
        <td className="px-2 py-3">
          <ChevronDown
            className={`h-4 w-4 text-subtle transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          />
        </td>
      </tr>

      {isExpanded && (
        <tr>
          <td colSpan={columns.length + 3} className="bg-muted/20 px-4 py-4">
            {isLoading || !detail ? (
              <div className="grid place-items-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-subtle" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold">
                    Period by period — the figure in brackets is the running total
                  </p>
                  <button
                    onClick={async () => {
                      try {
                        const module = await import('./reports/DeductionLedgerExport')
                        module.generateDeductionDetailPDF({
                          employeeName: detail.employee_name ?? row.employee_name,
                          rows: detail.rows,
                          running: detail.running,
                          meta: detail.meta,
                        })
                      } catch (caught) {
                        onExportError(caught.message || 'Could not build the file.')
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    History PDF
                  </button>
                </div>

                <div className="overflow-x-auto rounded-lg border border-line bg-card">
                  <table className="w-full text-xs">
                    <thead className="border-b border-line bg-muted/60">
                      <tr>
                        <th className="px-3 py-2 eyebrow text-left">Pay period</th>
                        {columns.map((column) => (
                          <th key={column} className="px-3 py-2 eyebrow text-right">
                            {labels[column]}
                          </th>
                        ))}
                        <th className="px-3 py-2 eyebrow text-right">Period total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {detail.rows.map((period) => (
                        <tr key={period.id}>
                          <td className="whitespace-nowrap px-3 py-2">
                            {period.pay_period_start} — {period.pay_period_end}
                          </td>
                          {columns.map((column) => (
                            <td key={column} className="px-3 py-2 text-right tabular-nums">
                              {period.amounts[column] > 0 ? (
                                <>
                                  {peso(period.amounts[column])}
                                  <span className="ml-1 text-subtle">
                                    ({peso(period.running[column])})
                                  </span>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                          ))}
                          <td className="px-3 py-2 text-right font-medium tabular-nums">
                            {peso(period.period_total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Yearly by client                                                           */
/* -------------------------------------------------------------------------- */

function ClientSummary({ options, onExportError }) {
  const [year, setYear] = useState(() => options.years[0] ?? new Date().getFullYear())
  const [client, setClient] = useState('')
  const [isExporting, setIsExporting] = useState(false)

  const params = useMemo(() => ({ year, client }), [year, client])
  const { data, isLoading, error } = useReport(api.clientSummary, params)

  const exportReport = async (kind) => {
    setIsExporting(true)
    try {
      const module = await import('./reports/ClientSummaryExport')
      const generate =
        kind === 'pdf' ? module.generateClientSummaryPDF : module.generateClientSummaryExcel

      await generate({ rows: data.rows, totals: data.totals, meta: data.meta })
    } catch (caught) {
      onExportError(caught.message || 'Could not build the file.')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
        <Info className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
        <p className="text-xs leading-relaxed text-accent-foreground">
          What each client cost over the year. <strong>Total cost</strong> is gross pay plus your
          own SSS, PhilHealth and Pag-IBIG employer contributions — those are paid on top of
          gross and never come out of the employee&rsquo;s pay, so billing from net or even from
          gross alone would undercharge. The PDF includes a month-by-month page per client.
        </p>
      </div>

      <div className="panel grid gap-4 p-4 sm:grid-cols-3">
        <YearSelect value={year} onChange={setYear} years={options.years} />

        <ScopeSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={options.clients}
          allLabel="All clients"
        />
      </div>

      {error && <ErrorSummary error={error} />}

      {isLoading ? (
        <Busy />
      ) : !data || data.rows.length === 0 ? (
        <Empty message={`No payroll was processed in ${year}.`} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="panel p-4">
              <p className="eyebrow">Total cost</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-accent">
                {peso(data.totals.total_cost)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Gross + employer share</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Gross pay</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {peso(data.totals.gross_pay)}
              </p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Employer share</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {peso(data.totals.employer_share_total)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Your contributions</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Clients</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{data.totals.clients}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.totals.headcount} deployment(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Highest cost first</p>
            <ExportButtons
              onPdf={() => exportReport('pdf')}
              onExcel={() => exportReport('excel')}
              isBusy={isExporting}
            />
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[52rem] text-sm">
                <thead className="border-b border-line bg-muted/60">
                  <tr>
                    <th className="px-4 py-3 eyebrow text-left">Client</th>
                    <th className="px-4 py-3 eyebrow text-right">Head</th>
                    <th className="px-4 py-3 eyebrow text-right">Gross</th>
                    <th className="px-4 py-3 eyebrow text-right">Deductions</th>
                    <th className="px-4 py-3 eyebrow text-right">Net pay</th>
                    <th className="px-4 py-3 eyebrow text-right">Employer share</th>
                    <th className="px-4 py-3 eyebrow text-right">Total cost</th>
                    <th className="px-4 py-3 eyebrow text-right">Per head</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {data.rows.map((row) => (
                    <tr key={row.client_name} className="transition-colors hover:bg-muted/40">
                      <td className="px-4 py-3">
                        <p className="font-medium">{row.client_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.records} payroll record(s)
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.headcount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{peso(row.gross_pay)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {peso(row.total_deductions)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{peso(row.net_pay)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {peso(row.employer_share_total)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-accent">
                        {peso(row.total_cost)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {peso(row.average_cost_per_head)}
                      </td>
                    </tr>
                  ))}
                </tbody>

                <tfoot className="border-t-2 border-line bg-muted/60 font-semibold">
                  <tr>
                    <td className="px-4 py-3">Total</td>
                    <td className="px-4 py-3 text-right tabular-nums">{data.totals.headcount}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.gross_pay)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.total_deductions)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.net_pay)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {peso(data.totals.employer_share_total)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-accent">
                      {peso(data.totals.total_cost)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Head counts are per client, so somebody deployed to two clients during the year is
            counted once for each.
          </p>
        </>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Reports that read across pay periods.
 *
 * Separate from the Export button on the payroll page, which produces the
 * documents for one pay period. These answer year-level questions — what is
 * owed in 13th month, what has been collected in loans, what a client cost —
 * and every figure is aggregated in the database rather than by downloading a
 * year of payroll into the browser.
 */
export default function Reports() {
  const [tab, setTab] = useState('thirteenth')
  const [options, setOptions] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [toast, setToast] = useState(null)

  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setLoadError(null)

    try {
      const response = await api.reportOptions(signal)
      setOptions(response.data)
    } catch (error) {
      if (error.name === 'AbortError') return
      setLoadError(error.message)
    } finally {
      // See the note in useReport: an aborted first request must not flip
      // this, or the "Could not load the reports" panel flashes on mount.
      if (! signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const onExportError = useCallback(
    (message) => setToast({ tone: 'error', message }),
    [],
  )

  if (isLoading) {
    return (
      <div className="grid place-items-center py-24">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  if (loadError || !options) {
    return (
      <div className="mx-auto max-w-3xl p-6 lg:p-8">
        <div className="panel p-8 text-center">
          <AlertTriangle className="mx-auto h-9 w-9 text-negative" />
          <p className="mt-3 text-sm font-medium">Could not load the reports</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {loadError || 'The server did not return anything. Check that the API is running.'}
          </p>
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

  const active = TABS.find((entry) => entry.key === tab) ?? TABS[0]

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5" />
          {active.blurb}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line">
        {TABS.map((entry) => {
          const Icon = entry.icon
          const isActive = entry.key === tab

          return (
            <button
              key={entry.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setTab(entry.key)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:border-line hover:text-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              {entry.label}
            </button>
          )
        })}
      </div>

      {/* Each tab is keyed so switching away resets its filters rather than
          leaving a stale year selected on a report it does not belong to. */}
      {tab === 'thirteenth' && (
        <ThirteenthMonth options={options} onExportError={onExportError} />
      )}
      {tab === 'deductions' && <Deductions options={options} onExportError={onExportError} />}
      {tab === 'clients' && <ClientSummary options={options} onExportError={onExportError} />}
    </div>
  )
}
