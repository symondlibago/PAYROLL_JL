import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  FileBarChart,
  History,
  LayoutDashboard,
  LogOut,
  Receipt,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { initials } from '@/lib/format'
import { useAuth } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/permissions'
import { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from '@/lib/layout'

/**
 * Navigation, grouped into sections so the rail stays legible as the system
 * grows past three screens.
 *
 * Each entry carries the ability needed to open it, and an entry the signed-in
 * account has no ability for is left out — along with its section, once empty.
 * Hiding it is tidiness, not security: the API refuses the request either way.
 *
 * Settings has no ability, because everyone may change their own details.
 */
const NAV_SECTIONS = [
  {
    label: 'Main',
    items: [
      {
        to: '/',
        label: 'Dashboard',
        icon: LayoutDashboard,
        end: true,
        ability: PERMISSIONS.DASHBOARD_VIEW,
      },
      {
        to: '/payroll',
        label: 'Office Payroll',
        icon: Wallet,
        ability: PERMISSIONS.PAYROLL_VIEW,
      },
    ],
  },
  {
    label: 'Workforce',
    items: [
      {
        to: '/employees',
        label: 'Employees',
        icon: Users,
        ability: PERMISSIONS.EMPLOYEES_VIEW,
      },
    ],
  },
  {
    label: 'Configuration',
    items: [
      {
        to: '/deductions',
        label: 'Deductions',
        icon: Receipt,
        ability: PERMISSIONS.DEDUCTIONS_VIEW,
      },
    ],
  },
  {
    label: 'Reporting',
    items: [
      {
        to: '/reports',
        label: 'Reports',
        icon: FileBarChart,
        ability: PERMISSIONS.REPORTS_VIEW,
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        to: '/users',
        label: 'Users & Access',
        icon: ShieldCheck,
        ability: PERMISSIONS.USERS_VIEW,
      },
      {
        to: '/audit',
        label: 'Audit Trail',
        icon: History,
        ability: PERMISSIONS.AUDIT_VIEW,
      },
    ],
  },
  {
    label: 'Account',
    items: [{ to: '/settings', label: 'Settings', icon: SettingsIcon, ability: null }],
  },
]

function NavItem({ item, isCollapsed, isActive, onNavigate }) {
  const Icon = item.icon

  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={isActive ? 'page' : undefined}
      title={isCollapsed ? item.label : undefined}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
        isActive
          ? 'bg-primary text-primary-foreground font-semibold'
          : 'text-rail-foreground/80 hover:bg-rail-hover hover:text-rail-foreground'
      } ${isCollapsed ? 'justify-center' : ''}`}
    >
      {/* Left indicator bar on the active item */}
      {isActive && (
        <motion.span
          layoutId="nav-active-indicator"
          className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-white"
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        />
      )}

      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />

      {!isCollapsed && <span className="truncate">{item.label}</span>}

      {/* Tooltip when collapsed */}
      {isCollapsed && (
        <span className="pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-md bg-rail-hover px-2.5 py-1.5 text-xs font-medium text-rail-foreground opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
          {item.label}
        </span>
      )}
    </Link>
  )
}

export default function Sidebar({ isCollapsed, onToggle, isMobile, isOpen, onClose }) {
  const location = useLocation()
  const { user, isAdmin, can, signOut } = useAuth()

  // On mobile the rail is a full-height overlay drawer, never collapsed-narrow.
  const collapsed = isMobile ? false : isCollapsed

  const isItemActive = (item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)

  const width = isMobile
    ? SIDEBAR_EXPANDED_WIDTH
    : collapsed
      ? SIDEBAR_COLLAPSED_WIDTH
      : SIDEBAR_EXPANDED_WIDTH

  return (
    <>
      {/* Scrim behind the mobile drawer */}
      <AnimatePresence>
        {isMobile && isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm lg:hidden"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      <motion.aside
        initial={false}
        animate={{
          width,
          x: isMobile ? (isOpen ? 0 : -SIDEBAR_EXPANDED_WIDTH) : 0,
        }}
        transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
        className="fixed left-0 top-0 z-50 flex h-screen flex-col border-r border-rail-border bg-rail"
      >
        {/* ---- Brand ------------------------------------------------------ */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-rail-border px-4 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
                JL
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold leading-tight text-rail-foreground">
                  Job Link Provider
                </span>
                <span className="block truncate text-[11px] leading-tight text-rail-muted">
                  Payroll System
                </span>
              </span>
            </div>
          )}

          {collapsed && (
            <span className="grid h-8 w-8 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
              JL
            </span>
          )}

          {isMobile && (
            <button
              onClick={onClose}
              aria-label="Close navigation"
              className="rounded-md p-1.5 text-rail-muted transition-colors hover:bg-rail-hover hover:text-rail-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* ---- Navigation ------------------------------------------------- */}
        <nav className="scroll-slim-rail flex-1 overflow-y-auto px-3 py-4">
          {NAV_SECTIONS.map((section) => {
            const items = section.items.filter((item) => can(item.ability))

            if (items.length === 0) return null

            return (
              <div key={section.label} className="mb-5 last:mb-0">
                {!collapsed && (
                  <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-rail-muted">
                    {section.label}
                  </p>
                )}
                {collapsed && <div className="mx-auto mb-2 h-px w-8 bg-rail-border" />}

                <div className="space-y-1">
                  {items.map((item) => (
                    <NavItem
                      key={item.to}
                      item={item}
                      isCollapsed={collapsed}
                      isActive={isItemActive(item)}
                      onNavigate={isMobile ? onClose : undefined}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </nav>

        {/* ---- User card -------------------------------------------------- */}
        <div className="shrink-0 border-t border-rail-border p-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <span
                title={user?.name}
                className="grid h-9 w-9 place-items-center rounded-full bg-rail-hover text-xs font-bold text-rail-foreground"
              >
                {initials(user?.name)}
              </span>
              <button
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
                className="group relative rounded-md p-2 text-rail-muted transition-colors hover:bg-negative/15 hover:text-negative"
              >
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </div>
          ) : (
            <div className="rounded-lg bg-rail-hover/60 p-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {initials(user?.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium leading-tight text-rail-foreground">
                    {user?.name ?? 'Signed in'}
                  </p>
                  <p className="truncate text-[11px] leading-tight text-rail-muted" title={user?.email}>
                    {user?.username ? `@${user.username}` : user?.email}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    isAdmin
                      ? 'bg-primary/20 text-indigo-300'
                      : 'bg-rail-foreground/10 text-rail-muted'
                  }`}
                >
                  {isAdmin ? 'Admin' : 'Restricted'}
                </span>

                <button
                  onClick={signOut}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-rail-muted transition-colors hover:bg-negative/15 hover:text-negative"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ---- Collapse toggle (desktop only) ----------------------------- */}
        {!isMobile && (
          <button
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="absolute -right-3 top-20 grid h-6 w-6 place-items-center rounded-full border border-line bg-card text-muted-foreground shadow-md transition-colors hover:text-primary"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </motion.aside>
    </>
  )
}
