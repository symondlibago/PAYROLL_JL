import { Suspense, lazy } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loader2, ShieldOff } from 'lucide-react'
import { AuthProvider, useAuth } from './lib/auth'
import { PERMISSIONS } from './lib/permissions'
import AppShell from './components/AppShell'
import ErrorBoundary from './components/ErrorBoundary'
import LoginPage from './components/LoginPage'

/**
 * Screens are loaded on demand rather than bundled together.
 *
 * Importing all of them at the top meant one 500 KB file that the browser had
 * to download, parse and compile before it could draw anything — including the
 * payroll tables, the audit trail and the whole reports screen, for somebody
 * who had only opened the dashboard. Parsing that much JavaScript is CPU work,
 * which is exactly what an older office PC has least of.
 *
 * Split this way, each screen is fetched the first time it is opened and then
 * cached. The sign-in page is deliberately NOT lazy: it is the first thing
 * everybody sees, and splitting it would add a round trip before the form
 * appears rather than removing one.
 */
const AuditLog = lazy(() => import('./components/AuditLog'))
const Dashboard = lazy(() => import('./components/Dashboard'))
const DeductionSettings = lazy(() => import('./components/DeductionSettings'))
const Employee = lazy(() => import('./components/Employee'))
const ForgotPassword = lazy(() => import('./components/ForgotPassword'))
const Reports = lazy(() => import('./components/Reports'))
const ResetPassword = lazy(() => import('./components/ResetPassword'))
const Settings = lazy(() => import('./components/Settings'))
const Users = lazy(() => import('./components/Users'))
const WorkersPayroll = lazy(() => import('./components/WorkersPayroll'))

function FullPageLoader({ label = 'Loading…' }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}


/** Blocks a route until there is a confirmed session. */
function RequireAuth({ children }) {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) return <FullPageLoader label="Checking your session…" />

  if (!isAuthenticated) {
    // Remember where they were headed so sign-in can return them there.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }

  return children
}

/** Keeps a signed-in user off the login and password-recovery screens. */
function RequireGuest({ children }) {
  const { isAuthenticated, isLoading, landingPath } = useAuth()

  if (isLoading) return <FullPageLoader label="Checking your session…" />
  if (isAuthenticated) return <Navigate to={landingPath} replace />

  return children
}

/**
 * A page the signed-in account must hold an ability for.
 *
 * The API enforces the same check on every request it serves, so this is not
 * the security boundary — it is what stops somebody who typed the address by
 * hand from landing on a screen where every request comes back 403.
 */
function RequirePermission({ ability, children }) {
  const { can, landingPath } = useAuth()

  if (can(ability)) return children

  return (
    <div className="mx-auto max-w-md p-6 lg:p-8">
      <div className="panel p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-muted">
          <ShieldOff className="h-6 w-6 text-muted-foreground" />
        </span>
        <h1 className="mt-4 text-lg font-semibold">You do not have access to this page</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ask an administrator to grant it on the Users &amp; Access page.
        </p>
        <Link
          to={landingPath}
          className="mt-5 inline-block rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
        >
          Go somewhere you can
        </Link>
      </div>
    </div>
  )
}

/**
 * The dashboard, or the first page this account can actually open.
 *
 * A restricted account may well have no dashboard access, and "/" is where both
 * signing in and any unknown address lead — so it has to resolve to something
 * real rather than to a refusal.
 */
function HomeRoute() {
  const { can, landingPath } = useAuth()

  if (can(PERMISSIONS.DASHBOARD_VIEW)) return <Dashboard />

  return <Navigate to={landingPath} replace />
}

/**
 * Routes.
 *
 * The whole app lives inside the router, including the login screen. It used to
 * sit outside: `<LoginPage>` was returned before `<Router>` was ever mounted, so
 * signing in mounted the router fresh against whatever URL happened to be in the
 * address bar, and nothing ever navigated to a known route. If that URL matched
 * no route — and there was no catch-all — you landed on an empty content area
 * and had to click "Dashboard" to get anywhere.
 *
 * Now: signing in navigates explicitly, and any unknown path redirects to the
 * dashboard instead of rendering nothing.
 */
function AppRoutes() {
  return (
    // One boundary around the whole tree: the fallback only ever shows for the
    // moment a screen's chunk is in flight, and the shell keeps its own
    // spinner for anything rendered inside it.
    <Suspense fallback={<FullPageLoader />}>
    <Routes>
      <Route
        path="/login"
        element={
          <RequireGuest>
            <LoginPage />
          </RequireGuest>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <RequireGuest>
            <ForgotPassword />
          </RequireGuest>
        }
      />
      <Route
        path="/reset-password"
        element={
          <RequireGuest>
            <ResetPassword />
          </RequireGuest>
        }
      />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<HomeRoute />} />

        {/* Every screen below is gated on the same ability key its API routes
            are. Settings is not gated: everyone may change their own details. */}
        <Route
          path="/payroll"
          element={
            <RequirePermission ability={PERMISSIONS.PAYROLL_VIEW}>
              <WorkersPayroll />
            </RequirePermission>
          }
        />
        <Route
          path="/employees"
          element={
            <RequirePermission ability={PERMISSIONS.EMPLOYEES_VIEW}>
              <Employee />
            </RequirePermission>
          }
        />
        <Route
          path="/deductions"
          element={
            <RequirePermission ability={PERMISSIONS.DEDUCTIONS_VIEW}>
              <DeductionSettings />
            </RequirePermission>
          }
        />
        <Route
          path="/reports"
          element={
            <RequirePermission ability={PERMISSIONS.REPORTS_VIEW}>
              <Reports />
            </RequirePermission>
          }
        />
        <Route
          path="/users"
          element={
            <RequirePermission ability={PERMISSIONS.USERS_VIEW}>
              <Users />
            </RequirePermission>
          }
        />
        <Route
          path="/audit"
          element={
            <RequirePermission ability={PERMISSIONS.AUDIT_VIEW}>
              <AuditLog />
            </RequirePermission>
          }
        />

        <Route path="/settings" element={<Settings />} />
      </Route>

      {/* Catch-all: an unknown URL goes home, never to a blank page. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
