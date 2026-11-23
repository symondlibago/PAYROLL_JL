/**
 * The single place this app talks to the backend.
 *
 * Replaces the previous arrangement where the base URL was hardcoded twice
 * (`utils/auth.js` and `components/Config.jsx`), and where some screens sent an
 * Authorization header while others used bare `fetch` with no token at all.
 */

/** The port `php artisan serve` is started on. */
const API_PORT = import.meta.env.VITE_API_PORT || '8000'

/**
 * Where the API is, worked out from the address this page was opened at.
 *
 * The system runs on one office PC and everybody else opens it over the
 * network, so there is no single correct address to hardcode: the person
 * sitting at that PC uses localhost, everybody else uses its LAN IP, and that
 * IP changes whenever the router hands out a new one.
 *
 * Reading the hostname back off the browser solves all of that. Open
 * http://192.168.1.50:5173 and the API is http://192.168.1.50:8000; open
 * http://localhost:5173 and it is http://localhost:8000. Nothing to configure,
 * and nothing to edit when the IP changes.
 */
function inferApiUrl() {
  // No `window` during a build or a test run.
  if (typeof window === 'undefined') {
    return `http://localhost:${API_PORT}/api`
  }

  const { protocol, hostname } = window.location

  return `${protocol}//${hostname}:${API_PORT}/api`
}

/**
 * An explicit VITE_API_URL always wins, for the case where the API is not on
 * the same machine as the frontend. `.env.production` sets it to a relative
 * `/api`, which is what a built app served by Laravel itself needs.
 */
export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, '') || inferApiUrl()

const TOKEN_KEY = 'auth_token'
const USER_KEY = 'user'

/* -------------------------------------------------------------------------- */
/* Token storage                                                              */
/* -------------------------------------------------------------------------- */

// localStorage throws in some privacy modes; never let that take down the app.
const safeStorage = {
  get(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* ignore */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  },
}

export const getToken = () => safeStorage.get(TOKEN_KEY)

export const getStoredUser = () => {
  const raw = safeStorage.get(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    safeStorage.remove(USER_KEY)
    return null
  }
}

export const storeSession = (token, user) => {
  safeStorage.set(TOKEN_KEY, token)
  safeStorage.set(USER_KEY, JSON.stringify(user))
}

export const clearSession = () => {
  safeStorage.remove(TOKEN_KEY)
  safeStorage.remove(USER_KEY)
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * A failed request, carrying enough detail for the UI to show something useful
 * instead of failing silently.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, errors = null, payload = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
    this.payload = payload
  }

  /** True when the server rejected the input (422). */
  get isValidation() {
    return this.status === 422
  }

  /** First message for a given field, if any. */
  fieldError(field) {
    return this.errors?.[field]?.[0] ?? null
  }

  /** Every validation message, flattened — handy for a summary banner. */
  get allMessages() {
    if (!this.errors) return [this.message]
    return Object.values(this.errors).flat()
  }
}

/* -------------------------------------------------------------------------- */
/* Session expiry                                                             */
/* -------------------------------------------------------------------------- */

const SESSION_EXPIRED_EVENT = 'payroll:session-expired'

export const onSessionExpired = (handler) => {
  window.addEventListener(SESSION_EXPIRED_EVENT, handler)
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler)
}

/* -------------------------------------------------------------------------- */
/* Request                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Make a request against the API.
 *
 * Resolves with the parsed JSON body, or throws an ApiError. Tokens now expire
 * after 12 hours, so a 401 is a normal event: the session is cleared and the app
 * is told to show the login screen.
 *
 * @param {string} path            Path relative to the API root, e.g. '/employees'.
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {object} [options.body]   Serialized as JSON.
 * @param {object} [options.params] Appended as a query string, skipping empty values.
 * @param {AbortSignal} [options.signal]
 */
export async function apiRequest(path, { method = 'GET', body, params, signal } = {}) {
  const token = getToken()

  let url = `${API_BASE_URL}${path}`

  if (params) {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        query.append(key, value)
      }
    }
    const queryString = query.toString()
    if (queryString) url += `?${queryString}`
  }

  let response
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(
      'Could not reach the server. Check your connection and that the API is running.',
      { status: 0 },
    )
  }

  // 204 and other empty responses have no body to parse.
  const text = await response.text()
  let payload = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }

  if (response.status === 401) {
    clearSession()
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
    throw new ApiError(payload?.message || 'Your session has expired. Please sign in again.', {
      status: 401,
      payload,
    })
  }

  if (!response.ok) {
    throw new ApiError(payload?.message || `Request failed (${response.status}).`, {
      status: response.status,
      errors: payload?.errors ?? null,
      payload,
    })
  }

  return payload
}

/* -------------------------------------------------------------------------- */
/* Endpoints                                                                  */
/* -------------------------------------------------------------------------- */

export const api = {
  // --- Session ---
  // `login` is either an email address or a username. For an account with a
  // PIN this returns { requires_pin: true, pin_token } and no token — the
  // token only comes from verifyPin below.
  login: (login, password) => apiRequest('/login', { method: 'POST', body: { login, password } }),
  verifyPin: (pinToken, pin) =>
    apiRequest('/login/pin', { method: 'POST', body: { pin_token: pinToken, pin } }),
  currentUser: (signal) => apiRequest('/user', { signal }),
  logout: () => apiRequest('/logout', { method: 'POST' }),

  // --- Account settings (always the signed-in user) ---
  profile: (signal) => apiRequest('/profile', { signal }),
  updateProfile: (data) => apiRequest('/profile', { method: 'PUT', body: data }),
  updatePassword: (data) => apiRequest('/profile/password', { method: 'PUT', body: data }),
  updatePin: (data) => apiRequest('/profile/pin', { method: 'PUT', body: data }),
  removePin: (currentPassword) =>
    apiRequest('/profile/pin', {
      method: 'DELETE',
      body: { current_password: currentPassword },
    }),

  // --- Password recovery ---
  forgotPassword: (email) => apiRequest('/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (data) => apiRequest('/reset-password', { method: 'POST', body: data }),

  // --- Dashboard ---
  // Pre-aggregated by the server. The alternative — downloading every payroll
  // record and every employee to add up in the browser — grew with each pay
  // period and put all the work on the slowest machine in the office.
  dashboard: (signal) => apiRequest('/dashboard', { signal }),

  // --- Employees ---
  listEmployees: (params, signal) => apiRequest('/employees', { params, signal }),
  createEmployee: (data) => apiRequest('/employees', { method: 'POST', body: data }),
  updateEmployee: (id, data) => apiRequest(`/employees/${id}`, { method: 'PUT', body: data }),
  deleteEmployee: (id) => apiRequest(`/employees/${id}`, { method: 'DELETE' }),
  restoreEmployee: (id) => apiRequest(`/employees/${id}/restore`, { method: 'POST' }),

  // --- Office payroll ---
  listPayrolls: (params, signal) => apiRequest('/office-payrolls', { params, signal }),
  createPayroll: (data) => apiRequest('/office-payrolls', { method: 'POST', body: data }),
  updatePayroll: (id, data) => apiRequest(`/office-payrolls/${id}`, { method: 'PUT', body: data }),
  updatePayrollStatus: (id, status) =>
    apiRequest(`/office-payrolls/${id}/status`, { method: 'PATCH', body: { status } }),
  deletePayroll: (id) => apiRequest(`/office-payrolls/${id}`, { method: 'DELETE' }),
  payrollDeductionDefaults: (signal) =>
    apiRequest('/office-payrolls/deduction-defaults', { signal }),

  // --- Deduction settings ---
  listDeductionSettings: (signal) => apiRequest('/deduction-settings', { signal }),
  saveDeductionSettings: (settings) =>
    apiRequest('/deduction-settings', { method: 'PUT', body: { settings } }),

  // --- Pay periods ---
  // Closing a period locks every payroll record in it.
  listPayrollPeriods: (signal) => apiRequest('/payroll-periods', { signal }),
  closePayrollPeriod: (from, to) =>
    apiRequest('/payroll-periods/close', { method: 'POST', body: { from, to } }),
  reopenPayrollPeriod: (from, to) =>
    apiRequest('/payroll-periods/reopen', { method: 'POST', body: { from, to } }),

  // --- Reports ---
  // Aggregated server-side: a year of payroll is tens of thousands of rows,
  // and only the summary comes back.
  reportOptions: (signal) => apiRequest('/reports/options', { signal }),
  thirteenthMonth: (params, signal) =>
    apiRequest('/reports/thirteenth-month', { params, signal }),
  deductionLedger: (params, signal) => apiRequest('/reports/deductions', { params, signal }),
  employeeDeductions: (employeeId, params, signal) =>
    apiRequest(`/reports/deductions/${employeeId}`, { params, signal }),
  clientSummary: (params, signal) => apiRequest('/reports/client-summary', { params, signal }),

  // --- Users and access ---
  // The list arrives with `meta.modules`, the catalogue of pages the tick list
  // is built from. It is deliberately not duplicated in the frontend: the API
  // is the authority on which abilities exist and what each one gates.
  listUsers: (signal) => apiRequest('/users', { signal }),
  createUser: (data) => apiRequest('/users', { method: 'POST', body: data }),
  updateUser: (id, data) => apiRequest(`/users/${id}`, { method: 'PATCH', body: data }),
  // Accounts are switched off, never deleted — deleting one would orphan its
  // entries in the audit trail. Deactivating also ends their open sessions.
  setUserActive: (id, isActive) =>
    apiRequest(`/users/${id}/status`, { method: 'PATCH', body: { is_active: isActive } }),

  // --- Audit trail ---
  listAuditLogs: (params, signal) => apiRequest('/audit-logs', { params, signal }),
  auditFilters: (signal) => apiRequest('/audit-logs/filters', { signal }),
}
