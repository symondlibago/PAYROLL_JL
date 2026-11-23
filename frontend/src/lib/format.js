/**
 * Shared formatters.
 *
 * Currency and date formatting was previously written inline in every screen,
 * with small inconsistencies between them (some places showed two decimal
 * places, some didn't; some crashed on a null date).
 */

const PESO = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Convert anything the API might send (string, number, null) to a number. */
export const toNumber = (value) => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** `₱12,345.67` */
export const peso = (value) => `₱${PESO.format(toNumber(value))}`

/** `12,345.67` — for table cells that already have a currency column header. */
export const amount = (value) => PESO.format(toNumber(value))

/** Compact peso for stat tiles: `₱1.2M`, `₱45.6K`, `₱920.00` */
export const pesoCompact = (value) => {
  const number = toNumber(value)
  const sign = number < 0 ? '-' : ''
  const magnitude = Math.abs(number)

  if (magnitude >= 1_000_000) return `${sign}₱${(magnitude / 1_000_000).toFixed(1)}M`
  if (magnitude >= 10_000) return `${sign}₱${(magnitude / 1_000).toFixed(1)}K`
  return `${sign}₱${PESO.format(magnitude)}`
}

/** `Oct 01, 2026` — returns '—' rather than 'Invalid Date'. */
export const shortDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' })
}

/** `Oct 01 – Oct 15, 2026` */
export const dateRange = (from, to) => {
  if (!from && !to) return '—'
  return `${shortDate(from)} – ${shortDate(to)}`
}

/** An ISO `YYYY-MM-DD` string for a date input, or ''. */
export const toDateInput = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

/** Initials for an avatar bubble. */
export const initials = (name) => {
  if (!name) return '?'
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
