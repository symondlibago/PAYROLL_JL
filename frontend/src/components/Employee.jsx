import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Edit2, Loader2, Plus, Search, Trash2, UserX } from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { peso } from '@/lib/format'
import { PERMISSIONS } from '@/lib/permissions'
import { AddEmployeeModal } from './EmployeeModals'
import { ConfirmDialog, Toast } from './Feedback'
import { SearchableSelect } from './CustomInputs'

export default function Employee() {
  // Opening this page needs `employees.view`; adding, editing and archiving
  // need `employees.manage` on top of it, which is a separate tick.
  const { can } = useAuth()
  const canManage = can(PERMISSIONS.EMPLOYEES_MANAGE)

  const [employees, setEmployees] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selected, setSelected] = useState(null)

  const [pendingDelete, setPendingDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [toast, setToast] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [positionFilter, setPositionFilter] = useState('All')
  const [clientFilter, setClientFilter] = useState('All')
  const [departmentFilter, setDepartmentFilter] = useState('All')

  const load = useCallback(async (signal) => {
    setIsLoading(true)
    setLoadError(null)

    try {
      const response = await api.listEmployees(undefined, signal)
      setEmployees(response.data ?? [])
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

  /** Distinct non-empty values for a column, across every employee. */
  const valuesFor = useCallback(
    (key) => [...new Set(employees.map((employee) => employee[key]).filter(Boolean))].sort(),
    [employees],
  )

  const optionsFor = useCallback(
    (key, label) => [
      { label: `All ${label}`, value: 'All' },
      ...valuesFor(key).map((value) => ({ label: value, value })),
    ],
    [valuesFor],
  )

  // Fed to the add/edit form so client and location suggest what is already
  // in use instead of being retyped from memory each time.
  const clientOptions = useMemo(() => valuesFor('client_name'), [valuesFor])
  const locationOptions = useMemo(() => valuesFor('department_location'), [valuesFor])

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()

    return employees.filter((employee) => {
      const matchesSearch =
        !term ||
        employee.name?.toLowerCase().includes(term) ||
        employee.id_number?.toLowerCase().includes(term) ||
        employee.position?.toLowerCase().includes(term)

      return (
        matchesSearch &&
        (positionFilter === 'All' || employee.position === positionFilter) &&
        (clientFilter === 'All' || employee.client_name === clientFilter) &&
        (departmentFilter === 'All' || employee.department_location === departmentFilter)
      )
    })
  }, [employees, searchTerm, positionFilter, clientFilter, departmentFilter])

  const handleDelete = async () => {
    if (!pendingDelete) return
    setIsDeleting(true)

    try {
      await api.deleteEmployee(pendingDelete.id)
      setPendingDelete(null)
      setToast({ tone: 'success', message: `${pendingDelete.name} was deleted.` })
      load()
    } catch (error) {
      // A 409 means the employee has payroll history, which must be preserved.
      setPendingDelete(null)
      setToast({ tone: 'error', message: error.message })
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workforce</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isLoading
              ? 'Loading employees…'
              : `${filtered.length} of ${employees.length} employee(s)`}
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => {
              setSelected(null)
              setIsFormOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground"
          >
            <Plus className="h-4 w-4" />
            Add employee
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="panel p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="employee-search" className="eyebrow block">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <input
                id="employee-search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Name, ID or position…"
                className="w-full rounded-lg border border-line bg-input py-2 pl-10 pr-3 text-sm placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <SearchableSelect
            label="Position"
            options={optionsFor('position', 'positions')}
            value={positionFilter}
            onChange={setPositionFilter}
          />
          <SearchableSelect
            label="Client"
            options={optionsFor('client_name', 'clients')}
            value={clientFilter}
            onChange={setClientFilter}
          />
          <SearchableSelect
            label="Location"
            options={optionsFor('department_location', 'locations')}
            value={departmentFilter}
            onChange={setDepartmentFilter}
          />
        </div>
      </div>

      {/* Table */}
      <div className="panel overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : loadError ? (
          <div className="px-6 py-16 text-center">
            <AlertTriangle className="mx-auto h-9 w-9 text-negative" />
            <p className="mt-3 text-sm font-medium">Could not load employees</p>
            <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
            <button
              onClick={() => load()}
              className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <UserX className="mx-auto h-9 w-9 text-subtle" />
            <p className="mt-3 text-sm text-muted-foreground">
              {employees.length === 0
                ? 'No employees have been added yet.'
                : 'No employees match these filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-muted/60">
                <tr>
                  <th className="px-5 py-3 eyebrow">Employee ID</th>
                  <th className="px-5 py-3 eyebrow">Name</th>
                  <th className="px-5 py-3 eyebrow">Position</th>
                  <th className="px-5 py-3 eyebrow">Client</th>
                  <th className="px-5 py-3 eyebrow">Location</th>
                  <th className="px-5 py-3 eyebrow text-right">Daily rate</th>
                  {canManage && <th className="px-5 py-3 eyebrow text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((employee) => (
                  <tr key={employee.id} className="transition-colors hover:bg-accent-soft/40">
                    <td className="px-5 py-3.5 text-xs font-semibold text-muted-foreground">
                      {employee.id_number || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-medium">{employee.name}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{employee.position}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {employee.client_name || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {employee.department_location || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium tabular-nums">
                      {peso(employee.rate)}
                    </td>

                    {canManage && (
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelected(employee)
                              setIsFormOpen(true)
                            }}
                            aria-label={`Edit ${employee.name}`}
                            className="rounded-md bg-accent-soft p-2 text-accent-foreground transition-colors hover:bg-accent hover:text-primary-foreground"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setPendingDelete(employee)}
                            aria-label={`Delete ${employee.name}`}
                            className="rounded-md bg-negative-soft p-2 text-negative transition-colors hover:bg-negative hover:text-white"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AddEmployeeModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSaved={(message) => {
          setToast({ tone: 'success', message })
          load()
        }}
        employeeData={selected}
        clientOptions={clientOptions}
        locationOptions={locationOptions}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title="Delete this employee?"
        description={
          pendingDelete
            ? `${pendingDelete.name} will be removed from the workforce list. Employees with payroll history cannot be deleted — that history has to be kept.`
            : ''
        }
        confirmLabel="Delete"
        isBusy={isDeleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
