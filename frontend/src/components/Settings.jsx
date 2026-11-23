import { useEffect, useState } from 'react'
import {
  AtSign,
  Check,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ConfirmDialog, ErrorSummary, Toast } from './Feedback'

const PIN_LENGTH = 6

const INPUT_CLASS =
  'w-full rounded-lg border border-line bg-input px-3 py-2.5 text-sm transition-colors ' +
  'placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'

function Field({ label, htmlFor, hint, error, children }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="eyebrow block">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] font-medium text-negative">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-subtle">{hint}</p>
      ) : null}
    </div>
  )
}

function Panel({ title, description, icon: Icon, children }) {
  return (
    <section className="panel p-6">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-foreground">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>

      <div className="mt-5">{children}</div>
    </section>
  )
}

function SubmitButton({ isBusy, children, disabled }) {
  return (
    <button
      type="submit"
      disabled={isBusy || disabled}
      className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
    >
      {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
}

/**
 * Account settings for the signed-in user.
 *
 * Every form here asks for the current password. Username and email are both
 * sign-in identifiers and the password and PIN are credentials, so each change
 * is one an attacker on an unattended signed-in browser must not be able to
 * make silently.
 */
export default function Settings() {
  const { user, updateUser } = useAuth()

  const [toast, setToast] = useState(null)

  /* --- Profile --------------------------------------------------------- */
  const [profile, setProfile] = useState({
    name: '',
    username: '',
    email: '',
    current_password: '',
  })
  const [profileError, setProfileError] = useState(null)
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  useEffect(() => {
    if (!user) return
    setProfile((previous) => ({
      ...previous,
      name: user.name ?? '',
      username: user.username ?? '',
      email: user.email ?? '',
    }))
  }, [user])

  const saveProfile = async (event) => {
    event.preventDefault()
    setIsSavingProfile(true)
    setProfileError(null)

    try {
      const response = await api.updateProfile(profile)
      updateUser(response.user)
      setProfile((previous) => ({ ...previous, current_password: '' }))
      setToast({ tone: 'success', message: response.message })
    } catch (error) {
      setProfileError(error)
    } finally {
      setIsSavingProfile(false)
    }
  }

  /* --- Password -------------------------------------------------------- */
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  })
  const [passwordError, setPasswordError] = useState(null)
  const [isSavingPassword, setIsSavingPassword] = useState(false)

  const savePassword = async (event) => {
    event.preventDefault()
    setIsSavingPassword(true)
    setPasswordError(null)

    try {
      const response = await api.updatePassword(passwordForm)
      setPasswordForm({ current_password: '', password: '', password_confirmation: '' })
      setToast({ tone: 'success', message: response.message })
    } catch (error) {
      setPasswordError(error)
    } finally {
      setIsSavingPassword(false)
    }
  }

  /* --- PIN -------------------------------------------------------------- */
  const [pinForm, setPinForm] = useState({
    current_password: '',
    pin: '',
    pin_confirmation: '',
  })
  const [pinError, setPinError] = useState(null)
  const [isSavingPin, setIsSavingPin] = useState(false)
  const [isRemovingPin, setIsRemovingPin] = useState(false)
  const [confirmRemovePin, setConfirmRemovePin] = useState(false)
  const [removePassword, setRemovePassword] = useState('')

  const onlyDigits = (value) => value.replace(/\D/g, '').slice(0, PIN_LENGTH)

  const savePin = async (event) => {
    event.preventDefault()
    setIsSavingPin(true)
    setPinError(null)

    try {
      const response = await api.updatePin(pinForm)
      updateUser(response.user)
      setPinForm({ current_password: '', pin: '', pin_confirmation: '' })
      setToast({ tone: 'success', message: response.message })
    } catch (error) {
      setPinError(error)
    } finally {
      setIsSavingPin(false)
    }
  }

  const removePin = async () => {
    setIsRemovingPin(true)

    try {
      const response = await api.removePin(removePassword)
      updateUser(response.user)
      setConfirmRemovePin(false)
      setRemovePassword('')
      setToast({ tone: 'success', message: response.message })
    } catch (error) {
      setConfirmRemovePin(false)
      setRemovePassword('')
      setToast({ tone: 'error', message: error.message })
    } finally {
      setIsRemovingPin(false)
    }
  }

  const fieldError = (error, field) => error?.fieldError?.(field) ?? null

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 lg:p-8">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage the details and credentials for your own account.
        </p>
      </div>

      {/* ---- Profile ---- */}
      <Panel
        title="Profile"
        description="Your display name and the two identifiers you can sign in with."
        icon={UserIcon}
      >
        <form onSubmit={saveProfile} className="space-y-4">
          {profileError && <ErrorSummary error={profileError} />}

          <Field label="Full name" htmlFor="name" error={fieldError(profileError, 'name')}>
            <input
              id="name"
              required
              value={profile.name}
              onChange={(event) => setProfile({ ...profile, name: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Username"
              htmlFor="username"
              hint="Letters, numbers, dots, dashes and underscores."
              error={fieldError(profileError, 'username')}
            >
              <div className="relative">
                <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                <input
                  id="username"
                  required
                  autoComplete="username"
                  value={profile.username}
                  onChange={(event) =>
                    setProfile({ ...profile, username: event.target.value.trim() })
                  }
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>
            </Field>

            <Field label="Email address" htmlFor="email" error={fieldError(profileError, 'email')}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                <input
                  id="email"
                  type="email"
                  required
                  value={profile.email}
                  onChange={(event) => setProfile({ ...profile, email: event.target.value })}
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>
            </Field>
          </div>

          <Field
            label="Current password"
            htmlFor="profile_current_password"
            hint="Required to change any sign-in detail."
            error={fieldError(profileError, 'current_password')}
          >
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <input
                id="profile_current_password"
                type="password"
                required
                autoComplete="current-password"
                value={profile.current_password}
                onChange={(event) =>
                  setProfile({ ...profile, current_password: event.target.value })
                }
                className={`${INPUT_CLASS} pl-9`}
              />
            </div>
          </Field>

          <div className="flex justify-end">
            <SubmitButton isBusy={isSavingProfile}>Save profile</SubmitButton>
          </div>
        </form>
      </Panel>

      {/* ---- Password ---- */}
      <Panel
        title="Password"
        description="Changing your password signs you out on every other device."
        icon={KeyRound}
      >
        <form onSubmit={savePassword} className="space-y-4">
          {passwordError && <ErrorSummary error={passwordError} />}

          <Field
            label="Current password"
            htmlFor="password_current"
            error={fieldError(passwordError, 'current_password')}
          >
            <input
              id="password_current"
              type="password"
              required
              autoComplete="current-password"
              value={passwordForm.current_password}
              onChange={(event) =>
                setPasswordForm({ ...passwordForm, current_password: event.target.value })
              }
              className={INPUT_CLASS}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="New password"
              htmlFor="password_new"
              hint="At least 10 characters, with letters and numbers."
              error={fieldError(passwordError, 'password')}
            >
              <input
                id="password_new"
                type="password"
                required
                autoComplete="new-password"
                value={passwordForm.password}
                onChange={(event) =>
                  setPasswordForm({ ...passwordForm, password: event.target.value })
                }
                className={INPUT_CLASS}
              />
            </Field>

            <Field label="Confirm new password" htmlFor="password_confirm">
              <input
                id="password_confirm"
                type="password"
                required
                autoComplete="new-password"
                value={passwordForm.password_confirmation}
                onChange={(event) =>
                  setPasswordForm({
                    ...passwordForm,
                    password_confirmation: event.target.value,
                  })
                }
                className={INPUT_CLASS}
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <SubmitButton isBusy={isSavingPassword}>Change password</SubmitButton>
          </div>
        </form>
      </Panel>

      {/* ---- PIN ---- */}
      <Panel
        title={`${PIN_LENGTH}-digit PIN`}
        description="A short code stored against your account, saved as a hash and never in plain text. It is not a replacement for your password."
        icon={ShieldCheck}
      >
        <div className="mb-5 flex items-center gap-2 rounded-lg bg-muted px-3 py-2">
          {user?.has_pin ? (
            <>
              <Check className="h-4 w-4 text-positive" />
              <span className="text-xs font-medium">A PIN is currently set.</span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">No PIN has been set yet.</span>
          )}
        </div>

        <form onSubmit={savePin} className="space-y-4">
          {pinError && <ErrorSummary error={pinError} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="New PIN"
              htmlFor="pin"
              hint={`Exactly ${PIN_LENGTH} digits.`}
              error={fieldError(pinError, 'pin')}
            >
              <input
                id="pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                required
                maxLength={PIN_LENGTH}
                value={pinForm.pin}
                onChange={(event) =>
                  setPinForm({ ...pinForm, pin: onlyDigits(event.target.value) })
                }
                placeholder="••••••"
                className={`${INPUT_CLASS} tracking-[0.4em]`}
              />
            </Field>

            <Field label="Confirm PIN" htmlFor="pin_confirm">
              <input
                id="pin_confirm"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                required
                maxLength={PIN_LENGTH}
                value={pinForm.pin_confirmation}
                onChange={(event) =>
                  setPinForm({ ...pinForm, pin_confirmation: onlyDigits(event.target.value) })
                }
                placeholder="••••••"
                className={`${INPUT_CLASS} tracking-[0.4em]`}
              />
            </Field>
          </div>

          <Field
            label="Current password"
            htmlFor="pin_current_password"
            error={fieldError(pinError, 'current_password')}
          >
            <input
              id="pin_current_password"
              type="password"
              required
              autoComplete="current-password"
              value={pinForm.current_password}
              onChange={(event) =>
                setPinForm({ ...pinForm, current_password: event.target.value })
              }
              className={INPUT_CLASS}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-3">
            {user?.has_pin && (
              <button
                type="button"
                onClick={() => setConfirmRemovePin(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-negative/20 bg-negative-soft px-4 py-2.5 text-sm font-semibold text-negative transition-colors hover:bg-negative hover:text-white"
              >
                <Trash2 className="h-4 w-4" />
                Remove PIN
              </button>
            )}

            <SubmitButton
              isBusy={isSavingPin}
              disabled={pinForm.pin.length !== PIN_LENGTH}
            >
              {user?.has_pin ? 'Change PIN' : 'Set PIN'}
            </SubmitButton>
          </div>
        </form>
      </Panel>

      <ConfirmDialog
        isOpen={confirmRemovePin}
        title="Remove your PIN?"
        description="Enter your current password to confirm."
        confirmLabel="Remove PIN"
        isBusy={isRemovingPin}
        onCancel={() => {
          setConfirmRemovePin(false)
          setRemovePassword('')
        }}
        onConfirm={removePin}
      >
        <input
          type="password"
          autoComplete="current-password"
          value={removePassword}
          onChange={(event) => setRemovePassword(event.target.value)}
          placeholder="Current password"
          className={INPUT_CLASS}
        />
      </ConfirmDialog>
    </div>
  )
}
