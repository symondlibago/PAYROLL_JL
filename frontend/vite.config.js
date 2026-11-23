import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

/**
 * The PWA plugin was removed.
 *
 * It was configured with `registerType: 'autoUpdate'` and dev service workers
 * enabled, which meant: a service worker cached the app shell (risking a stale
 * build being served to someone running payroll), its generated `dev-dist/`
 * output was committed to git, and its manifest pointed at /icon-192.png and
 * /icon-512.png — two files that never existed in the repository.
 *
 * An internal payroll tool gains nothing from offline support, so the whole
 * plugin went rather than being repaired.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Listen on every interface, not just localhost, so the rest of the office
    // can reach the dev server. Equivalent to passing --host, set here as well
    // so it does not depend on remembering the flag.
    host: true,
    port: 5173,
    // Fail rather than quietly moving to 5174 if the port is taken. People
    // bookmark this address and it gets written down — a port that silently
    // changes is worse than being told something else is already using it
    // (usually a copy of the system left running in another window).
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        // Each screen already splits itself, via React.lazy in App.jsx. These
        // are the shared libraries underneath them.
        //
        // PDF and spreadsheet generation are kept apart rather than bundled as
        // one "reports" chunk: together they are most of a megabyte, and
        // somebody choosing PDF should not also be made to download the Excel
        // library. Neither is fetched until an export is actually run.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          pdf: ['jspdf', 'jspdf-autotable'],
          excel: ['xlsx'],
        },
      },
    },
    // The default is 500 and the PDF/Excel chunks are legitimately above it.
    // Raised so a real regression in the main bundle is not lost among
    // warnings about chunks that are deliberately large and lazily loaded.
    chunkSizeWarningLimit: 800,
  },
})
