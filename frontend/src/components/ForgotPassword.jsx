import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'

/**
 * Request a reset link.
 *
 * The confirmation is the same whether or not the address has an account, so
 * this page cannot be used to find out who is registered.
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setIsSending(true)
    setError('')

    try {
      await api.forgotPassword(email)
      setSent(true)
    } catch (caught) {
      setError(
        caught.status === 429
          ? 'A reset link was sent recently. Please wait a minute before asking for another.'
          : caught.message,
      )
    } finally {
      setIsSending(false)
    }
  }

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
          {sent ? (
            <div className="text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-positive-soft">
                <CheckCircle2 className="h-7 w-7 text-positive" />
              </span>
              <h1 className="mt-5 text-xl font-bold text-gray-900">Check your email</h1>
              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                If <strong className="text-gray-700">{email}</strong> has an account, a reset link
                is on its way. The link expires in 60 minutes.
              </p>

              <Link
                to="/login"
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-accent transition-opacity hover:opacity-80"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to sign in
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-7 text-center">
                <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/30">
                  JL
                </span>
                <h1 className="text-xl font-bold text-gray-900">Forgot your password?</h1>
                <p className="mt-1.5 text-sm text-gray-500">
                  Enter your email address and we will send you a link to set a new one.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-4"
                >
                  <div className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                  <p className="text-sm font-medium text-red-600">{error}</p>
                </div>
              )}

              <form onSubmit={submit} className="space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="email"
                    className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                  >
                    Email address
                  </label>
                  <div className="group relative">
                    <Mail className="absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400 transition-colors group-focus-within:text-primary" />
                    <input
                      id="email"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="enhanced-input h-12 w-full rounded-xl pl-12 pr-4 text-gray-900 placeholder-gray-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSending}
                  className="enhanced-button h-12 w-full rounded-xl font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSending ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Sending…
                    </span>
                  ) : (
                    'Send reset link'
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
