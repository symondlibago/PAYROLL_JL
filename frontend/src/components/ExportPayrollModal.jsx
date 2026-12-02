import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Calendar, FileDown, X } from 'lucide-react'
import { CustomDatePicker, SearchableSelect } from './CustomInputs'

const REPORT_TYPES = [
  { label: 'Payroll Sheet (PDF, landscape)', value: 'payroll_sheet' },
  { label: 'Payroll Sheet (Excel)', value: 'payroll_sheet_excel' },
  { label: 'Deduction Schedule (PDF)', value: 'deduction_schedule' },
  { label: 'Contributions (PDF)', value: 'contributions' },
  { label: 'Employee Payslips (3 per page)', value: 'payslip' },
]

export function ExportPayrollModal({ isOpen, onClose, onGenerate, count }) {
  const [payPeriod, setPayPeriod] = useState('')
  const [payDate, setPayDate] = useState('')
  const [reportType, setReportType] = useState('payroll_sheet')

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18 }}
        role="dialog"
        aria-modal="true"
        className="form-solid w-full max-w-md overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between bg-rail px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-rail-foreground">
              <FileDown className="h-4 w-4" />
              Export reports
            </h2>
            <p className="mt-0.5 text-xs text-rail-muted">
              {count} record(s) match the current filters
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

        <div className="space-y-5 p-6">
          <div className="relative z-30">
            <SearchableSelect
              label="Report type"
              options={REPORT_TYPES}
              value={reportType}
              onChange={setReportType}
            />
          </div>

          <div className="relative z-20">
            <label className="eyebrow mb-1.5 flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              Pay period
            </label>
            <CustomDatePicker value={payPeriod} onChange={setPayPeriod} />
          </div>

          <div className="relative z-10">
            <label className="eyebrow mb-1.5 flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              Pay date
            </label>
            <CustomDatePicker value={payDate} onChange={setPayDate} />
          </div>

          <p className="rounded-lg bg-muted px-3 py-2 text-[11px] leading-snug text-muted-foreground">
            The report covers exactly the records currently shown in the table, so adjust the
            filters before exporting.
          </p>
        </div>

        <div className="flex gap-3 border-t border-line bg-muted/50 p-5">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            Cancel
          </button>
          <button
            onClick={() => onGenerate(payPeriod, payDate, reportType)}
            disabled={!payPeriod || !payDate || count === 0}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileDown className="h-4 w-4" />
            Generate
          </button>
        </div>
      </motion.div>
    </div>
  )
}
