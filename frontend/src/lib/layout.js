/**
 * Shell dimensions, shared by the sidebar and the content area so the two can
 * never disagree about how much room the rail takes up.
 *
 * In their own module rather than exported from Sidebar.jsx: a file that
 * exports both a component and plain constants breaks Vite's fast refresh.
 */
export const SIDEBAR_EXPANDED_WIDTH = 264
export const SIDEBAR_COLLAPSED_WIDTH = 76

/** Below this viewport width the sidebar becomes an overlay drawer. */
export const MOBILE_BREAKPOINT = 1024
