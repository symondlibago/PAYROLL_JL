# Payroll System — Frontend

React 19 + Vite 6 + Tailwind 4 SPA for the Laravel API in `../backend`.

Setup, environment variables and deployment are in the [root README](../README.md).

```bash
pnpm install     # not npm — node_modules is a pnpm tree
pnpm dev
pnpm lint
pnpm build
```

## Layout

```
src/
├── App.jsx                  Routes and auth guards
├── index.css                Palette tokens + global styles (the only stylesheet)
├── lib/
│   ├── api.js               The single API client: base URL, token, errors
│   ├── auth.jsx             AuthProvider / useAuth — verifies the token on boot
│   ├── format.js            Currency, date and initials formatters
│   ├── layout.js            Shell dimensions
│   ├── payrollRates.js      Premium multipliers + live preview maths
│   └── payrollStatus.js     Workflow statuses and their colours
└── components/
    ├── AppShell.jsx         Sidebar + content frame
    ├── Sidebar.jsx          Navigation rail
    ├── Dashboard.jsx        Latest-period figures, status breakdown, alerts
    ├── WorkersPayroll.jsx   Payroll table, filters, exports
    ├── Employee.jsx         Workforce list
    ├── Settings.jsx         Profile, password, PIN
    ├── Feedback.jsx         Toast, ConfirmDialog, ErrorSummary
    └── *PDF.jsx / *Excel.jsx  Report generators (lazy-loaded)
```

## Conventions

- **All API calls go through `lib/api.js`.** It attaches the bearer token,
  raises a typed `ApiError` (with `fieldError()` for 422s) and signs the user
  out on a 401. Do not call `fetch` directly from a component.
- **Colours come from the tokens in `index.css`** — `bg-card`, `text-accent`,
  `text-positive`, `border-line` and so on. No raw hex in components.
- **Report generators are loaded on demand** in `WorkersPayroll.jsx`. jspdf and
  xlsx are ~700 kB together; importing them at the top of the file would put
  that on the critical path for everyone.
- **Payroll multipliers live in `lib/payrollRates.js` and must match
  `PayrollCalculator.php`.** A backend test fails the build if they drift.

## Environment

`VITE_API_URL` — the API base URL including `/api`, no trailing slash. Baked in
at build time, so set it before building for production.
