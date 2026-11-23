import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileX2,
  History,
  Loader2,
  PencilLine,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react'
import { api } from '@/lib/api'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'

const EVENT_STYLE = {
  created: { icon: FilePlus2, chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  updated: { icon: PencilLine, chip: 'bg-sky-50 text-sky-700 ring-sky-200' },
  deleted: { icon: FileX2, chip: 'bg-amber-50 text-amber-700 ring-amber-200' },
  force_deleted: { icon: ShieldAlert, chip: 'bg-rose-50 text-rose-700 ring-rose-200' },
  restored: { icon: RotateCcw, chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
}

const formatStamp = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const prettyField = (field) => field.replaceAll('_', ' ')

const prettyValue = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  return String(value)
}

/**
 * One row's before/after, shown only for the fields that changed.
 */
function ChangeDetail({ entry }) {
  const fields = Object.keys(entry.new_values ?? entry.old_values ?? {})

  if (fields.length === 0) {
    return <p className="text-xs text-subtle">No field-level detail recorded.</p>
  }

  return (
    <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field} className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <dt className="font-semibold capitalize text-muted-foreground">{prettyField(field)}</dt>
          <dd className="flex flex-wrap items-baseline gap-1.5">
            {entry.old_values?.[field] !== undefined && (
              <>
                <span className="text-negative line-through">
                  {prettyValue(entry.old_values[field])}
                </span>
                <span className="text-subtle">→</span>
              </>
            )}
            <span className="font-medium text-foreground">
              {prettyValue(entry.new_values?.[field])}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The audit trail.
 *
 * Read-only by construction — the API offers no way to change an entry and the
 * model refuses to be updated or deleted. Admin only.
 */
export default function AuditLog() {
  const [entries, setEntries] = useState([])
  const [meta, setMeta] = useState(null)
  const [filters, setFilters] = useState({ types: [], events: [], users: {} })
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [expanded, setExpanded] = useState(null)

  const [page, setPage] = useState(1)
  const [type, setType] = useState('')
  const [event, setEvent] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')

  const load = useCallback(
    async (signal) => {
      setIsLoading(true)
      setLoadError(null)

      try {
        const response = await api.listAuditLogs({ page, type, event, from, to, search }, signal)
        setEntries(response.data ?? [])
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
    },
    [page, type, event, from, to, search],
  )

  useEffect(() => {
    const controller = new AbortController()
    // Debounced so typing in the search box is not one request per keystroke.
    const timer = setTimeout(() => load(controller.signal), 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [load])

  useEffect(() => {
    const controller = new AbortController()

    api
      .auditFilters(controller.signal)
      .then((response) => setFilters(response.data))
      .catch(() => {
        /* filter lists are a convenience; the page works without them */
      })

    return () => controller.abort()
  }, [])

  // Any filter change restarts at page one.
  useEffect(() => setPage(1), [type, event, from, to, search])

  const hasFilters = type || event || from || to || search

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit trail</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every change to employees, payroll and accounts — who, what and when.
          {meta ? ` ${meta.total} entries.` : ''}
        </p>
      </div>

      {/* Filters */}
      <div className="panel relative z-20 p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="space-y-1.5">
            <label htmlFor="audit-search" className="eyebrow block">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <input
                id="audit-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Employee, payslip…"
                className="h-[38px] w-full rounded-lg border border-line bg-input pl-10 pr-3 text-sm placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <SearchableSelect
            label="Record type"
            options={[
              { label: 'All types', value: '' },
              ...(filters.types ?? []).map((value) => ({ label: value, value })),
            ]}
            value={type}
            onChange={setType}
            placeholder="All types"
          />

          <SearchableSelect
            label="Event"
            options={[
              { label: 'All events', value: '' },
              ...(filters.events ?? []).map((value) => ({
                label: value.replaceAll('_', ' '),
                value,
              })),
            ]}
            value={event}
            onChange={setEvent}
            placeholder="All events"
          />

          <CustomDatePicker label="From" value={from} onChange={setFrom} />
          <CustomDatePicker label="To" value={to} onChange={setTo} align="right" />
        </div>

        {hasFilters && (
          <button
            onClick={() => {
              setType('')
              setEvent('')
              setFrom('')
              setTo('')
              setSearch('')
            }}
            className="mt-3 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Entries */}
      <div className="panel relative z-10 overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : loadError ? (
          <div className="px-6 py-16 text-center">
            <AlertTriangle className="mx-auto h-9 w-9 text-negative" />
            <p className="mt-3 text-sm font-medium">Could not load the audit trail</p>
            <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <History className="mx-auto h-9 w-9 text-subtle" />
            <p className="mt-3 text-sm text-muted-foreground">
              {hasFilters ? 'No entries match these filters.' : 'Nothing recorded yet.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {entries.map((entry) => {
              const style = EVENT_STYLE[entry.event] ?? EVENT_STYLE.updated
              const Icon = style.icon
              const isOpen = expanded === entry.id
              const hasDetail = entry.old_values || entry.new_values

              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : entry.id)}
                    disabled={!hasDetail}
                    className="flex w-full items-start gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/50 disabled:cursor-default"
                  >
                    <span
                      className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${style.chip}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="font-semibold">{entry.user_name}</span>
                        <span className="text-muted-foreground">
                          {' '}
                          {entry.event.replaceAll('_', ' ')}{' '}
                        </span>
                        <span className="font-medium">{entry.description}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatStamp(entry.created_at)}
                        {entry.user_role ? ` · ${entry.user_role}` : ''}
                        {entry.ip_address ? ` · ${entry.ip_address}` : ''}
                      </p>
                    </div>

                    <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {entry.record_type ?? ''}
                    </span>
                  </button>

                  {isOpen && hasDetail && (
                    <div className="border-t border-line bg-muted/40 px-5 py-4 pl-[4.5rem]">
                      <ChangeDetail entry={entry} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {/* Pagination */}
        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3">
            <p className="text-xs text-muted-foreground">
              Page {meta.current_page} of {meta.last_page}
            </p>

            <div className="flex gap-2">
              <button
                onClick={() => setPage((previous) => Math.max(1, previous - 1))}
                disabled={meta.current_page <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                onClick={() => setPage((previous) => previous + 1)}
                disabled={meta.current_page >= meta.last_page}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
