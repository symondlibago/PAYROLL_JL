/**
 * Payroll workflow statuses — one definition, used by the status chips in the
 * payroll table and by the dashboard breakdown, so the two can never disagree.
 *
 * Must stay in sync with OfficePayroll::STATUSES on the backend, which is also
 * the enum on the office_payrolls table.
 *
 * The hex values are a categorical palette validated with the dataviz skill's
 * checker (lightness band, chroma floor, colourblind separation, normal-vision
 * separation and contrast against the card surface all pass). A neutral grey for
 * "On Hold" was the obvious first choice but failed two checks: it reads as grey
 * rather than a colour, and it sat too close to the emerald for "Paid" to be
 * reliably told apart. Violet passes and still reads as an exception state.
 *
 * Every status is always shown with its text label, so colour is never the only
 * thing carrying meaning.
 */
export const PAYROLL_STATUSES = [
  {
    value: 'Pending',
    hex: '#d97706',
    chip: 'bg-amber-50 text-amber-700 ring-amber-200',
    dot: 'bg-amber-600',
  },
  {
    value: 'Processing',
    hex: '#0284c7',
    chip: 'bg-sky-50 text-sky-700 ring-sky-200',
    dot: 'bg-sky-600',
  },
  {
    value: 'Released',
    hex: '#4f46e5',
    chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    dot: 'bg-indigo-600',
  },
  {
    value: 'Paid',
    hex: '#059669',
    chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-600',
  },
  {
    value: 'On Hold',
    hex: '#9333ea',
    chip: 'bg-purple-50 text-purple-700 ring-purple-200',
    dot: 'bg-purple-600',
  },
]

export const STATUS_VALUES = PAYROLL_STATUSES.map((status) => status.value)

const BY_VALUE = new Map(PAYROLL_STATUSES.map((status) => [status.value, status]))

export const statusMeta = (value) => BY_VALUE.get(value) ?? PAYROLL_STATUSES[0]

export const MODES_OF_PAYMENT = ['AUB', 'EAST WEST', 'Cash', 'Palawan']
