import { Component } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

/**
 * Catches render errors so a single bad value cannot blank the whole app.
 *
 * Without one, any exception thrown during render unmounts the entire tree and
 * leaves a white page with nothing but a console message — which, on a payroll
 * screen in the middle of a pay run, tells the operator nothing about whether
 * their work was saved.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Unhandled render error:', error, info)
  }

  render() {
    const { error } = this.state

    if (!error) return this.props.children

    return (
      <div className="grid min-h-screen place-items-center bg-background p-6">
        <div className="panel w-full max-w-lg p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-negative-soft">
            <AlertTriangle className="h-6 w-6 text-negative" />
          </span>

          <h1 className="mt-4 text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The page could not be displayed. Any payroll you had already saved is unaffected —
            records are only stored when the server confirms them.
          </p>

          <pre className="scroll-slim mt-4 max-h-32 overflow-auto rounded-lg bg-muted p-3 text-left text-xs text-muted-foreground">
            {error.message}
          </pre>

          <button
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent-foreground"
          >
            <RefreshCw className="h-4 w-4" />
            Reload the page
          </button>
        </div>
      </div>
    )
  }
}
