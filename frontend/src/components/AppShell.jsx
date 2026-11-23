import { Suspense, useEffect, useState } from 'react'
import { Loader2, Menu } from 'lucide-react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import {
  MOBILE_BREAKPOINT,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_EXPANDED_WIDTH,
} from '@/lib/layout'

const COLLAPSE_KEY = 'sidebar_collapsed'

const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === 'true'
  } catch {
    return false
  }
}

/**
 * The authenticated layout: a fixed rail plus the current screen.
 *
 * The collapsed/expanded choice is remembered per browser, which is a
 * per-viewer convenience and the right use for localStorage.
 */
export default function AppShell() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < MOBILE_BREAKPOINT)
  const [isCollapsed, setIsCollapsed] = useState(readCollapsed)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)

    const handleChange = (event) => {
      setIsMobile(event.matches)
      if (!event.matches) setIsDrawerOpen(false)
    }

    setIsMobile(query.matches)
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])

  const toggleCollapsed = () => {
    setIsCollapsed((previous) => {
      const next = !previous
      try {
        localStorage.setItem(COLLAPSE_KEY, String(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const contentOffset = isMobile
    ? 0
    : isCollapsed
      ? SIDEBAR_COLLAPSED_WIDTH
      : SIDEBAR_EXPANDED_WIDTH

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        isCollapsed={isCollapsed}
        onToggle={toggleCollapsed}
        isMobile={isMobile}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />

      <div
        className="flex min-h-screen flex-col transition-[margin] duration-200 ease-out"
        style={{ marginLeft: contentOffset }}
      >
        {/* Mobile top bar — the only place the drawer can be opened */}
        {isMobile && (
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-card/95 px-4 backdrop-blur">
            <button
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold">Payroll System</span>
          </header>
        )}

        <main className="flex-1">
          {/* Screens are code-split, so the first visit to one waits on a
              download. Suspending here rather than above the shell keeps the
              sidebar and header on screen while that happens — the app stays
              navigable instead of flashing to a blank page. */}
          <Suspense
            fallback={
              <div className="grid place-items-center py-24">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
