/**
 * Premium multipliers for the payroll form's live preview.
 *
 * These MUST match the constants in `backend/app/Services/PayrollCalculator.php`.
 * The backend is authoritative — it recomputes every figure before storing —
 * but the form shows the operator a running gross/net as they type, and if the
 * two tables disagree the operator approves one number while the system saves
 * another.
 *
 * The backend test `tests/Unit/PayrollRateParityTest.php` reads this file and
 * fails the build if any value here drifts from its PHP counterpart, so keep the
 * `KEY: number` shape below — that test parses it.
 *
 * All multipliers are premium-inclusive totals: 2.00 means "200% of the base
 * rate", not "base rate plus 200%".
 */
export const PAYROLL_RATES = {
  HOURS_PER_DAY: 8,

  // Holiday / rest day
  SUNDAY_REST_DAY: 1.3,
  SPECIAL_DAY: 1.3,
  SPECIAL_DAY_REST_DAY: 1.5,
  REGULAR_HOLIDAY: 2.0,
  REGULAR_HOLIDAY_REST_DAY: 2.6,

  // Night differential
  ND_ORDINARY: 1.1,
  ND_REST_SPECIAL: 1.43,
  ND_REGULAR_HOLIDAY: 2.2,

  // Overtime (hours only)
  OT_REGULAR: 1.25,
  OT_REST_DAY: 1.69,
  OT_SPECIAL_DAY: 1.69,
  OT_SPECIAL_REST_DAY: 1.95,
  OT_REGULAR_HOLIDAY: 2.6,

  // Employer shares, applied to the employee share.
  // Placeholders — real SSS/PhilHealth/Pag-IBIG employer shares come from the
  // published contribution tables, not a fixed multiple of the employee share.
  EMPLOYER_SHARE_SSS: 2.0,
  EMPLOYER_SHARE_PHILHEALTH: 1.0,
  EMPLOYER_SHARE_PAGIBIG: 1.0,
}

/**
 * A multiplier as the percentage shown on the form, e.g. 1.1 -> "110%".
 *
 * Not `multiplier * 100`. These are binary floating-point numbers, and the
 * ones that cannot be represented exactly leak their error the moment they are
 * scaled: 1.1 * 100 is 110.00000000000001 and 2.2 * 100 is 220.00000000000003,
 * which is what the night differential labels were showing.
 *
 * Rounding to one decimal place keeps a rate like 1.125 readable as 112.5%
 * while discarding the noise. Labels only — the arithmetic uses the raw
 * multipliers, and the server recomputes every figure anyway.
 */
export const percent = (multiplier) => `${Math.round(multiplier * 1000) / 10}%`

/**
 * Day/hour premium pairs, in the order they appear on the form.
 * Each entry: [daysField, hoursField, multiplier]
 */
export const HOLIDAY_COMPONENTS = [
  ['sunday_rest_day_days', 'sunday_rest_day_hours', PAYROLL_RATES.SUNDAY_REST_DAY],
  ['special_day_days', 'special_day_hours', PAYROLL_RATES.SPECIAL_DAY],
  ['special_day_rest_day_days', 'special_day_rest_day_hours', PAYROLL_RATES.SPECIAL_DAY_REST_DAY],
  ['regular_holiday_days', 'regular_holiday_hours', PAYROLL_RATES.REGULAR_HOLIDAY],
  [
    'regular_holiday_rest_day_days',
    'regular_holiday_rest_day_hours',
    PAYROLL_RATES.REGULAR_HOLIDAY_REST_DAY,
  ],
]

export const NIGHT_DIFF_COMPONENTS = [
  ['nd_ordinary_days', 'nd_ordinary_hours', PAYROLL_RATES.ND_ORDINARY],
  ['nd_rest_special_days', 'nd_rest_special_hours', PAYROLL_RATES.ND_REST_SPECIAL],
  ['nd_regular_holiday_days', 'nd_regular_holiday_hours', PAYROLL_RATES.ND_REGULAR_HOLIDAY],
]

/** Overtime pairs: [hoursField, multiplier] */
export const OVERTIME_COMPONENTS = [
  ['ot_regular_hours', PAYROLL_RATES.OT_REGULAR],
  ['ot_rest_day_hours', PAYROLL_RATES.OT_REST_DAY],
  ['ot_special_day_hours', PAYROLL_RATES.OT_SPECIAL_DAY],
  ['ot_special_rest_day_hours', PAYROLL_RATES.OT_SPECIAL_REST_DAY],
  ['ot_regular_holiday_hours', PAYROLL_RATES.OT_REGULAR_HOLIDAY],
]

/** Employee-paid deduction fields, all summed into total deductions. */
export const DEDUCTION_FIELDS = [
  'sss_deduction',
  'philhealth_deduction',
  'pagibig_deduction',
  'proc_fee_deduction',
  'gbond_deduction',
  'uniform_deduction',
  'sss_loan_deduction',
  'pagibig_loan_deduction',
  'sss_calamity_loan_deduction',
  'pagibig_calamity_loan_deduction',
  'others_deduction',
]

/** Attendance and premium inputs, matching PayrollCalculator::ATTENDANCE_FIELDS. */
export const ATTENDANCE_FIELDS = [
  'total_days_worked',
  'total_hours_worked',
  'total_late_minutes',
  ...HOLIDAY_COMPONENTS.flatMap(([days, hours]) => [days, hours]),
  ...NIGHT_DIFF_COMPONENTS.flatMap(([days, hours]) => [days, hours]),
  ...OVERTIME_COMPONENTS.map(([hours]) => hours),
]

/** Flat earnings and remarks. */
export const EARNINGS_FIELDS = [
  'allowance_amount',
  'allowance_remarks',
  'ecola',
  'adjustment_1',
  'adjustment_2',
  'others_deduction_remarks',
]

/**
 * Every field the payroll form is allowed to send.
 *
 * Computed figures (basic_salary, gross_pay, total_deductions, net_pay, the
 * employer shares) are deliberately absent: the server recomputes them from the
 * inputs and ignores anything the client claims they should be.
 */
export const PAYROLL_INPUT_FIELDS = [
  'pay_period_start',
  'pay_period_end',
  'mode_of_payment',
  'status',
  ...ATTENDANCE_FIELDS,
  ...EARNINGS_FIELDS,
  ...DEDUCTION_FIELDS,
]

const toNumber = (value) => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Preview the gross / deductions / net for a set of form inputs.
 *
 * Mirrors PayrollCalculator::compute(). Display only — the stored figures are
 * always the ones the backend computes.
 *
 * @param {object} form      Raw form state (strings are fine).
 * @param {number} dailyRate Employee daily rate.
 * @param {number} hourlyRate Employee hourly rate.
 */
export function previewPayroll(form, dailyRate, hourlyRate) {
  const value = (field) => toNumber(form?.[field])

  const basic = dailyRate * value('total_days_worked') + hourlyRate * value('total_hours_worked')
  const lateDeduction = (hourlyRate / 60) * value('total_late_minutes')

  const premium = (daysField, hoursField, multiplier) =>
    value(daysField) * dailyRate * multiplier + value(hoursField) * hourlyRate * multiplier

  const holiday = HOLIDAY_COMPONENTS.reduce(
    (total, [days, hours, multiplier]) => total + premium(days, hours, multiplier),
    0,
  )

  const nightDiff = NIGHT_DIFF_COMPONENTS.reduce(
    (total, [days, hours, multiplier]) => total + premium(days, hours, multiplier),
    0,
  )

  const overtime = OVERTIME_COMPONENTS.reduce(
    (total, [hours, multiplier]) => total + value(hours) * hourlyRate * multiplier,
    0,
  )

  const gross =
    basic +
    holiday +
    nightDiff +
    overtime +
    value('allowance_amount') +
    value('ecola') +
    value('adjustment_1') +
    value('adjustment_2')

  const deductions =
    lateDeduction + DEDUCTION_FIELDS.reduce((total, field) => total + value(field), 0)

  return {
    basic,
    holiday,
    nightDiff,
    overtime,
    lateDeduction,
    gross,
    deductions,
    net: gross - deductions,
  }
}

/** Employer share for a given employee share, for display next to the input. */
export function employerShare(employeeShare, multiplier) {
  const amount = toNumber(employeeShare)
  if (amount === 0) return ''
  return (amount * multiplier).toFixed(2)
}
