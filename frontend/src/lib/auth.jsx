import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, clearSession, getStoredUser, getToken, onSessionExpired, storeSession } from './api'
import { firstAllowedPath } from './permissions'

/**
 * Authentication state for the whole app.
 *
 * On boot this verifies the stored token against the API rather than just
 * checking that a token string exists in localStorage. Tokens now expire after
 * 12 hours, so a stored token is not proof of a live session — without this
 * check the app would render, then fail every request it made.
 */

const AuthContext = createContext(null)

export const ROLE_ADMIN = 'admin'
export const ROLE_STAFF = 'staff'

export function AuthProvider({ children }) {
  // Optimistically show the stored user so a reload doesn't flash the login
  // screen; `status` stays 'checking' until the token is confirmed.
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null))
  const [status, setStatus] = useState(() => (getToken() ? 'checking' : 'signed-out'))

  useEffect(() => {
    if (!getToken()) {
      setStatus('signed-out')
      return
    }

    const controller = new AbortController()

    api
      .currentUser(controller.signal)
      .then((response) => {
        setUser(response.user)
        storeSession(getToken(), response.user)
        setStatus('signed-in')
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        // A 401 has already cleared the session inside apiRequest.
        clearSession()
        setUser(null)
        setStatus('signed-out')
      })

    return () => controller.abort()
  }, [])

  // A token that expires mid-session surfaces here, from any request.
  useEffect(
    () =>
      onSessionExpired(() => {
        setUser(null)
        setStatus('signed-out')
      }),
    [],
  )

  /** Store a completed sign-in response. */
  const acceptSession = useCallback((response) => {
    storeSession(response.token, response.user)
    setUser(response.user)
    setStatus('signed-in')
    return response.user
  }, [])

  /**
   * First step. `identifier` is either an email address or a username.
   *
   * For an account with a PIN this does NOT sign in — it returns
   * `{ requiresPin: true, pinToken }` and the caller must then call
   * `verifyPin`. No token exists until that succeeds.
   *
   * @returns {Promise<{requiresPin: true, pinToken: string} | {requiresPin: false, user: object}>}
   */
  const signIn = useCallback(
    async (identifier, password) => {
      const response = await api.login(identifier, password)

      if (response.requires_pin) {
        return { requiresPin: true, pinToken: response.pin_token }
      }

      return { requiresPin: false, user: acceptSession(response) }
    },
    [acceptSession],
  )

  /** Second step: exchange the PIN challenge for a token. */
  const verifyPin = useCallback(
    async (pinToken, pin) => {
      const response = await api.verifyPin(pinToken, pin)
      return acceptSession(response)
    },
    [acceptSession],
  )

  /**
   * Replace the cached user after a settings change, so the sidebar and the
   * settings form immediately reflect a new name, username or email.
   */
  const updateUser = useCallback((nextUser) => {
    setUser(nextUser)
    const token = getToken()
    if (token) storeSession(token, nextUser)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // Revoking server-side is best effort — the local session goes either way.
    }
    clearSession()
    setUser(null)
    setStatus('signed-out')
  }, [])

  /**
   * The abilities this account holds, already resolved by the API — an
   * administrator arrives with the full list rather than an empty one.
   */
  const permissions = useMemo(() => user?.permissions ?? [], [user])

  /**
   * Whether the signed-in account holds an ability.
   *
   * Used to hide navigation and buttons. It is not a security boundary: the API
   * checks the same thing on every request, and is what actually refuses.
   */
  const can = useCallback(
    (ability) => (ability ? permissions.includes(ability) : true),
    [permissions],
  )

  const canAny = useCallback(
    (abilities) => abilities.some((ability) => can(ability)),
    [can],
  )

  const value = useMemo(
    () => ({
      user,
      status,
      isLoading: status === 'checking',
      isAuthenticated: status === 'signed-in' && Boolean(user),
      isAdmin: user?.role === ROLE_ADMIN,
      permissions,
      can,
      canAny,
      // Where to land after signing in. A restricted account may have no
      // dashboard access, so this is not always '/'.
      landingPath: firstAllowedPath(can),
      signIn,
      verifyPin,
      signOut,
      updateUser,
    }),
    [user, status, permissions, can, canAny, signIn, verifyPin, signOut, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside an <AuthProvider>.')
  }

  return context
}
