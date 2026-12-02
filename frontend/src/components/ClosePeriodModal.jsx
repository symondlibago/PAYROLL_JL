import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarCheck, Loader2, Lock, LockOpen, ShieldCheck, X } from 'lucide-react'
import { api } from '@/lib/api'
import { dateRange, peso } from '@/lib/format'
import { ConfirmDialog, ErrorSummary } from './Feedback'

/**
 * Close a pay period, which freezes every payroll record inside it.
 *
 * This is what replaced the pay-run workflow. The useful part of a pay run was
 * never the Draft → Approval → Approved ceremony, it was having a point after
 * which the numbers are final: without it a payslip from six months ago is as
 * editable as today's, and the audit trail only records that figures kept
 * changing.
 *
 * Reopening is possible but audited, so an honest mistake is recoverable while
 * a quiet edit to closed books is not.
 */
export function ClosePeriodModal({ isOpen, onClose, onChanged }) {
  const [periods, setPeriods] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await api.listPayrollPeriods(signal)
      setPeriods(response.data ?? [])
    } catch (caught) {
      if (caught.name === 'AbortError') return
      setError(caught)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return

    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [isOpen, load])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  const act = async (period, shouldClose) => {
    const key = `${period.pay_period_start}:${period.pay_period_end}`
    setBusyKey(key)
    setError(null)

    try {
      const call = shouldClose ? api.closePayrollPeriod : api.reopenPayrollPeriod
      const response = await call(period.pay_period_start, period.pay_period_end)

      await load()
      onChanged?.(response.message)
    } catch (caught) {
      setError(caught)
    } finally {
      setBusyKey(null)
      setConfirm(null)
    }
  }

  if (!isOpen) return null

  return (
    <>
      <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          className="form-solid flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between bg-rail px-6 py-4">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-rail-foreground">
                <CalendarCheck className="h-4 w-4" />
                Pay periods
              </h2>
              <p className="mt-0.5 text-xs text-rail-muted">
                Close a period once everyone in it has been paid.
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
            <div className="mb-5 flex items-start gap-3 rounded-lg border border-line bg-accent-soft p-4">
              <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-accent-foreground" />
              <p className="text-xs leading-relaxed text-accent-foreground">
                A closed period is final — its payroll records cannot be edited, re-statused or
                deleted. You can reopen one if you have to, and that reopening is recorded in the
                audit trail along with who did it.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <ErrorSummary error={error} />
              </div>
            )}

            {isLoading ? (
              <div className="grid place-items-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : periods.length === 0 ? (
              <p className="rounded-lg bg-muted px-4 py-10 text-center text-sm text-muted-foreground">
                No payroll has been processed yet.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {periods.map((period) => {
                  const key = `${period.pay_period_start}:${period.pay_period_end}`
                  const isBusy = busyKey === key

                  return (
                    <li
                      key={key}
                      className="flex flex-wrap items-center gap-4 px-4 py-3.5 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 font-medium">
                          {dateRange(period.pay_period_start, period.pay_period_end)}
                          {period.is_closed && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-inset ring-emerald-200">
                              <Lock className="h-2.5 w-2.5" />
                              Closed
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {period.employee_count} employee
                          {period.employee_count === 1 ? '' : 's'} · net {peso(period.net_total)}
                          {!period.is_closed && period.locked_count > 0
                            ? ` · ${period.locked_count} already locked`
                            : ''}
                        </p>
                      </div>

                      {period.is_closed ? (
                        <button
                          onClick={() => setConfirm({ period, action: 'reopen' })}
                          disabled={isBusy}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-xs font-semibold transition-colors hover:bg-muted disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <LockOpen className="h-3.5 w-3.5" />
                          )}
                          Reopen
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirm({ period, action: 'close' })}
                          disabled={isBusy}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-accent-foreground disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          Close period
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="shrink-0 border-t border-line bg-muted/50 p-5">
            <button
              onClick={onClose}
              className="w-full rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirm)}
        title={
          confirm?.action === 'close'
            ? 'Close this pay period?'
            : 'Reopen this pay period?'
        }
        description={
          confirm
            ? confirm.action === 'close'
              ? `All ${confirm.period.employee_count} payroll record(s) covering ${dateRange(
                  confirm.period.pay_period_start,
                  confirm.period.pay_period_end,
                )} become final and can no longer be edited or deleted.`
              : `Payroll covering ${dateRange(
                  confirm.period.pay_period_start,
                  confirm.period.pay_period_end,
                )} becomes editable again. This is recorded in the audit trail.`
            : ''
        }
        confirmLabel={confirm?.action === 'close' ? 'Close period' : 'Reopen'}
        isBusy={busyKey !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => act(confirm.period, confirm.action === 'close')}
      />
    </>
  )
}

export default ClosePeriodModal
