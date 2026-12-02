import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react'

/**
 * Shared feedback primitives.
 *
 * Several screens previously swallowed failures: a save that returned 422 just
 * closed nothing and said nothing, so the operator could not tell a successful
 * save from a rejected one. Everything that can fail now reports.
 */

const TONES = {
  success: {
    icon: CheckCircle2,
    bar: 'bg-positive',
    iconColor: 'text-positive',
  },
  error: {
    icon: AlertTriangle,
    bar: 'bg-negative',
    iconColor: 'text-negative',
  },
}

/** Transient confirmation or failure notice, bottom-right. */
export function Toast({ message, tone = 'success', onClose, duration = 4000 }) {
  useEffect(() => {
    if (!duration) return
    const timer = setTimeout(onClose, duration)
    return () => clearTimeout(timer)
  }, [duration, onClose, message])

  const { icon: Icon, bar, iconColor } = TONES[tone] ?? TONES.success

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        role="status"
        aria-live="polite"
        className="fixed bottom-6 right-6 z-[70] flex max-w-sm items-start gap-3 overflow-hidden rounded-xl border border-line bg-card p-4 pr-10 shadow-2xl"
      >
        <span className={`absolute left-0 top-0 h-full w-1 ${bar}`} />
        <Icon className={`mt-px h-5 w-5 shrink-0 ${iconColor}`} />
        <p className="text-sm font-medium leading-snug">{message}</p>
        <button
          onClick={onClose}
          aria-label="Dismiss"
          className="absolute right-3 top-3 rounded-md p-1 text-subtle transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    </AnimatePresence>
  )
}

/**
 * Destructive-action confirmation.
 *
 * Replaces `window.confirm`, which could not explain the consequence and looked
 * nothing like the rest of the app.
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isBusy = false,
  onConfirm,
  onCancel,
  children,
}) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isBusy) onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isBusy, onCancel])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16 }}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="form-solid w-full max-w-sm rounded-xl border border-line bg-card p-6 text-center shadow-2xl"
      >
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-negative-soft">
          <AlertTriangle className="h-6 w-6 text-negative" />
        </span>

        <h2 className="mt-4 font-semibold">{title}</h2>
        {description && (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}

        {/* Optional extra input, e.g. a password confirmation. */}
        {children && <div className="mt-4 text-left">{children}</div>}

        <div className="mt-6 flex gap-3">
          <button
            onClick={onCancel}
            disabled={isBusy}
            className="flex-1 rounded-lg border border-line px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={isBusy}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-negative px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

/**
 * Validation summary for a form, listing every message the API returned.
 */
export function ErrorSummary({ error }) {
  if (!error) return null

  const messages = error.allMessages ?? [error.message]

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-negative/20 bg-negative-soft p-3.5"
    >
      <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-negative" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-negative">
          {error.isValidation ? 'Please correct the following' : 'Could not save'}
        </p>
        <ul className="mt-1 space-y-0.5">
          {messages.map((message, index) => (
            <li key={index} className="text-xs leading-snug text-negative/90">
              {message}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
