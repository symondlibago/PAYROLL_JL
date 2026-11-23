import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BadgeAlert,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { dateRange, peso, pesoCompact, shortDate } from '@/lib/format'
import { PAYROLL_STATUSES, statusMeta } from '@/lib/payrollStatus'
import { PERMISSIONS } from '@/lib/permissions'

/**
 * Dashboard.
 *
 * This screen previously called six endpoints — /expenses, /equipment, /tasks,
 * /payrolls/site, /payrolls/office and /vehicles — none of which exist in a
 * payroll system; their controllers were left behind in the equipment-monitoring
 * app. Each call failed, each failure was swallowed, and the result was a page
 * of ₱0.00 tiles reporting "All systems running smoothly".
 *
 * It is now built from the two things this system actually has: payroll records
 * and employees.
 */

function StatTile({ label, value, sublabel, icon: Icon, tone = 'neutral', isLoading }) {
  const tones = {
    neutral: 'bg-muted text-foreground',
    positive: 'bg-positive-soft text-positive',
    negative: 'bg-negative-soft text-negative',
    accent: 'bg-accent-soft text-accent-foreground',
  }

  return (
    <div className="panel p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{label}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>

      <p className="mt-3 text-2xl font-semibold tracking-tight">
        {isLoading ? <Loader2 className="h-6 w-6 animate-spin text-subtle" /> : value}
      </p>

      {sublabel && !isLoading && (
        <p className="mt-1 text-xs text-muted-foreground">{sublabel}</p>
      )}
    </div>
  )
}

/**
 * Composition across the five workflow states.
 *
 * A segmented bar with a 2px surface gap between fills, plus a legend that names
 * every state and its count — identity is never carried by colour alone.
 */
function StatusBreakdown({ counts, total }) {
  if (total === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No payroll records yet.
      </p>
    )
  }

  const present = PAYROLL_STATUSES.filter((status) => counts[status.value] > 0)

  return (
    <div>
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full">
        {present.map((status) => (
          <div
            key={status.value}
            style={{
              width: `${(counts[status.value] / total) * 100}%`,
              backgroundColor: status.hex,
            }}
            className="h-full first:rounded-l-full last:rounded-r-full"
            title={`${status.value}: ${counts[status.value]}`}
          />
        ))}
      </div>

      <ul className="mt-5 space-y-2.5">
        {PAYROLL_STATUSES.map((status) => {
          const count = counts[status.value] ?? 0
          const share = total > 0 ? Math.round((count / total) * 100) : 0

          return (
            <li key={status.value} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: status.hex }}
              />
              <span className="flex-1 text-foreground">{status.value}</span>
              <span className="text-xs text-muted-foreground">{share}%</span>
              <span className="w-8 text-right font-semibold tabular-nums">{count}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function Dashboard() {
  // This screen summarises two areas that are separately permitted, so a
  // restricted account may be entitled to one and not the other. Each half is
  // fetched only if allowed, and the cards for the other half stay hidden —
  // asking anyway would turn a page of partial figures into a page of errors.
  const { can } = useAuth()
  const canSeePayroll = can(PERMISSIONS.PAYROLL_VIEW)
  const canSeeEmployees = can(PERMISSIONS.EMPLOYEES_VIEW)

  const [data, setData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)

  /**
   * One small request.
   *
   * This used to fetch every payroll record ever processed plus every office
   * employee, and add the columns up here. The totals were right, but the
   * amount of data moved and parsed grew with every pay period — and all of
   * that work happened on whichever machine the person was using. The server
   * now does the arithmetic and sends back the few dozen numbers on screen.
   */
  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await api.dashboard(signal)
      setData(response.data)
      setLastUpdated(new Date())
    } catch (caught) {
      if (caught.name === 'AbortError') return
      setError(caught instanceof ApiError ? caught.message : 'Could not load the dashboard.')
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
   * Figures are reported for the most recent pay period rather than for all time
   * — "total payroll ever" is not a number anyone makes a decision from.
   */
  const summary = useMemo(() => {
    const payroll = data?.payroll
    const period = payroll?.latest_period

    // Zero-filled by the API, but defaulted here too so the breakdown still
    // renders for an account with no payroll access.
    const counts = Object.fromEntries(
      PAYROLL_STATUSES.map((status) => [
        status.value,
        payroll?.status_counts?.[status.value] ?? 0,
      ]),
    )

    return {
      counts,
      statusTotal: payroll?.total_records ?? 0,
      latestEnd: period?.end ?? null,
      latestStart: period?.start ?? null,
      periodCount: period?.records ?? 0,
      gross: period?.gross ?? 0,
      deductions: period?.deductions ?? 0,
      net: period?.net ?? 0,
      pending: counts.Pending + counts.Processing,
      negativeNet: payroll?.negative_net ?? 0,
    }
  }, [data])

  const recent = data?.payroll?.recent ?? []
  const employeeCount = data?.workforce?.office_employees ?? 0
  const missingDetails = data?.workforce?.missing_details ?? 0

  const alerts = useMemo(() => {
    const items = []

    if (summary.pending > 0) {
      items.push({
        tone: 'warning',
        icon: Clock,
        message: `${summary.pending} payroll record(s) are still pending or processing.`,
        to: '/payroll',
      })
    }

    if (summary.negativeNet > 0) {
      items.push({
        tone: 'negative',
        icon: BadgeAlert,
        message: `${summary.negativeNet} record(s) have a negative net pay — deductions exceed earnings.`,
        to: '/payroll',
      })
    }

    if (missingDetails > 0) {
      items.push({
        tone: 'warning',
        icon: AlertTriangle,
        message: `${missingDetails} employee(s) are missing government IDs or bank details.`,
        to: '/employees',
      })
    }

    return items
  }, [summary, missingDetails])

  if (error) {
    return (
      <div className="p-6 lg:p-8">
        <div className="panel mx-auto max-w-md p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-negative-soft">
            <AlertTriangle className="h-6 w-6 text-negative" />
          </span>
          <h2 className="mt-4 font-semibold">Could not load the dashboard</h2>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <button
            onClick={() => load()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent-foreground"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {!canSeePayroll
              ? 'Payroll figures are not part of your access.'
              : summary.latestEnd
                ? `Latest pay period: ${dateRange(summary.latestStart, summary.latestEnd)}`
                : 'No payroll has been processed yet.'}
          </p>
        </div>

        <button
          onClick={() => load()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Refresh
        </button>
      </div>

      {/* KPI row — figures for the latest pay period. Each tile appears only
          if its underlying area is part of this account's access. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canSeePayroll && (
          <>
            <StatTile
              label="Net pay"
              value={pesoCompact(summary.net)}
              sublabel={`${summary.periodCount} employee(s) this period`}
              icon={Wallet}
              tone="accent"
              isLoading={isLoading}
            />
            <StatTile
              label="Gross pay"
              value={pesoCompact(summary.gross)}
              sublabel="Before deductions"
              icon={TrendingUp}
              tone="positive"
              isLoading={isLoading}
            />
            <StatTile
              label="Deductions"
              value={pesoCompact(summary.deductions)}
              sublabel="Contributions, loans, tardiness"
              icon={TrendingDown}
              tone="negative"
              isLoading={isLoading}
            />
          </>
        )}

        {canSeeEmployees && (
          <StatTile
            label="Office employees"
            value={employeeCount}
            sublabel="Active in the workforce list"
            icon={Users}
            isLoading={isLoading}
          />
        )}
      </div>

      <div
        className={`grid grid-cols-1 gap-6 ${canSeePayroll ? 'lg:grid-cols-3' : 'lg:grid-cols-1'}`}
      >
        {/* Recent payroll */}
        {canSeePayroll && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="panel lg:col-span-2"
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Recent payroll</h2>
            <Link
              to="/payroll"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent transition-opacity hover:opacity-80"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {isLoading ? (
            <div className="grid place-items-center py-14">
              <Loader2 className="h-6 w-6 animate-spin text-subtle" />
            </div>
          ) : recent.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <p className="text-sm text-muted-foreground">No payroll records yet.</p>
              <Link
                to="/payroll"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent"
              >
                Process the first payroll
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((payroll) => {
                const status = statusMeta(payroll.status)

                return (
                  <li
                    key={payroll.id}
                    className="flex items-center gap-4 px-5 py-3.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{payroll.employee_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {payroll.position} · {shortDate(payroll.pay_period_end)}
                      </p>
                    </div>

                    <span
                      className={`hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset sm:inline ${status.chip}`}
                    >
                      {payroll.status}
                    </span>

                    <span className="shrink-0 font-semibold tabular-nums">
                      {peso(payroll.net_pay)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </motion.div>
        )}

        {/* Right column */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="space-y-6"
        >
          {canSeePayroll && (
            <div className="panel p-5">
              <h2 className="text-sm font-semibold">Payroll by status</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                All {summary.statusTotal} record(s)
              </p>

              <div className="mt-4">
                {isLoading ? (
                  <div className="grid place-items-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-subtle" />
                  </div>
                ) : (
                  <StatusBreakdown counts={summary.counts} total={summary.statusTotal} />
                )}
              </div>
            </div>
          )}

          <div className="panel p-5">
            <h2 className="text-sm font-semibold">Needs attention</h2>

            <div className="mt-4">
              {isLoading ? (
                <div className="grid place-items-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-subtle" />
                </div>
              ) : alerts.length === 0 ? (
                <div className="py-6 text-center">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-positive" />
                  <p className="mt-2 text-sm text-muted-foreground">
                    Nothing needs attention.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {alerts.map((alert, index) => {
                    const Icon = alert.icon
                    const tone =
                      alert.tone === 'negative'
                        ? 'bg-negative-soft text-negative'
                        : 'bg-warning-soft text-warning'

                    return (
                      <li key={index}>
                        <Link
                          to={alert.to}
                          className="flex items-start gap-3 rounded-lg p-2 -m-2 transition-colors hover:bg-muted"
                        >
                          <span
                            className={`mt-px grid h-7 w-7 shrink-0 place-items-center rounded-md ${tone}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <p className="text-sm leading-snug text-foreground">{alert.message}</p>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {lastUpdated && (
        <p className="text-center text-[11px] text-subtle">
          Last updated {lastUpdated.toLocaleTimeString()}
        </p>
      )}
    </div>
  )
}
