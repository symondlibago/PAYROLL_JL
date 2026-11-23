import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldAlert } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'

/**
 * Set a new password from an emailed link.
 *
 * The token and address arrive as query parameters, put there by the link the
 * backend builds (see AppServiceProvider::configurePasswordResetLinks).
 */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const token = params.get('token') ?? ''
  const email = params.get('email') ?? ''

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setError(null)

    try {
      await api.resetPassword({
        token,
        email,
        password,
        password_confirmation: confirmation,
      })

      setDone(true)
      // Give them a moment to read the confirmation before the login screen.
      setTimeout(() => navigate('/login', { replace: true }), 2500)
    } catch (caught) {
      setError(caught)
    } finally {
      setIsSaving(false)
    }
  }

  const fieldError = error?.fieldError?.('password') ?? null
  const generalError = error && !fieldError ? error.message : null

  const linkIsUsable = token && email

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-gray-50/50 px-4 font-mono">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -inset-10 opacity-40">
          <div className="absolute left-1/4 top-1/4 h-96 w-96 animate-pulse rounded-full bg-indigo-900/10 mix-blend-multiply blur-3xl" />
          <div
            className="absolute right-1/4 top-1/3 h-96 w-96 animate-pulse rounded-full bg-indigo-700/10 mix-blend-multiply blur-3xl"
            style={{ animationDelay: '2s' }}
          />
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="rounded-3xl border border-line bg-white/90 p-8 shadow-2xl backdrop-blur-xl md:p-10">
          {done ? (
            <div className="text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-positive-soft">
                <CheckCircle2 className="h-7 w-7 text-positive" />
              </span>
              <h1 className="mt-5 text-xl font-bold text-gray-900">Password changed</h1>
              <p className="mt-2 text-sm text-gray-500">
                Taking you to the sign-in screen…
              </p>
            </div>
          ) : !linkIsUsable ? (
            <div className="text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-negative-soft">
                <ShieldAlert className="h-7 w-7 text-negative" />
              </span>
              <h1 className="mt-5 text-xl font-bold text-gray-900">This link is incomplete</h1>
              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                Open the reset link from your email exactly as it was sent, or request a new one.
              </p>
              <Link
                to="/forgot-password"
                className="mt-6 inline-block text-sm font-semibold text-accent transition-opacity hover:opacity-80"
              >
                Request a new link
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-7 text-center">
                <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/30">
                  JL
                </span>
                <h1 className="text-xl font-bold text-gray-900">Set a new password</h1>
                <p className="mt-1.5 break-all text-sm text-gray-500">{email}</p>
              </div>

              {generalError && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-red-100 bg-red-50 p-4"
                >
                  <ShieldAlert className="mt-px h-4 w-4 shrink-0 text-red-500" />
                  <p className="text-sm font-medium text-red-600">{generalError}</p>
                </div>
              )}

              <form onSubmit={submit} className="space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="password"
                    className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                  >
                    New password
                  </label>
                  <div className="group relative">
                    <Lock className="absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400 transition-colors group-focus-within:text-primary" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 10 characters"
                      className="enhanced-input h-12 w-full rounded-xl pl-12 pr-12 text-gray-900 placeholder-gray-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((previous) => !previous)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-4 top-1/2 z-10 -translate-y-1/2 text-gray-400 transition-colors hover:text-primary"
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                  {fieldError && (
                    <p className="ml-1 text-xs font-medium text-negative">{fieldError}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="password_confirmation"
                    className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                  >
                    Confirm new password
                  </label>
                  <div className="group relative">
                    <Lock className="absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400 transition-colors group-focus-within:text-primary" />
                    <input
                      id="password_confirmation"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      placeholder="••••••••"
                      className="enhanced-input h-12 w-full rounded-xl pl-12 pr-4 text-gray-900 placeholder-gray-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="enhanced-button h-12 w-full rounded-xl font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSaving ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Saving…
                    </span>
                  ) : (
                    'Change password'
                  )}
                </button>
              </form>

              <div className="mt-6 text-center">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-800"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  )
}
