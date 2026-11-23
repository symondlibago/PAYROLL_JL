import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  COMPANY_NAME,
  downloadSheet,
  drawLetterhead,
  drawPageNumbers,
  money,
  numeric,
} from './letterhead'

/**
 * Everything deducted from each employee over a date range.
 *
 * Eleven deduction columns plus a total does not fit a portrait page, so the
 * PDF is landscape legal and drops any column that is zero for everybody —
 * a report about G-Bond and loans should not be half empty columns for
 * deductions this employer does not use.
 */

/** Columns with at least one non-zero figure, in catalogue order. */
const usedColumns = (columns, totals) =>
  columns.filter((column) => (totals.amounts[column] ?? 0) !== 0)

const shortLabel = (label) =>
  label
    .replace(/\bContribution\b/i, '')
    .replace(/\bDeduction\b/i, '')
    .trim()

export function generateDeductionLedgerPDF({ rows, totals, meta, scope }) {
  const doc = new jsPDF('l', 'mm', 'legal')
  const columns = usedColumns(meta.columns, totals)

  const startY = drawLetterhead(doc, {
    title: 'Deductions by Employee',
    lines: [
      `Coverage: ${meta.from} to ${meta.to}`,
      `Scope: ${scope || 'All employees'}`,
      'Amounts are the total collected over the coverage period.',
    ],
  })

  autoTable(doc, {
    startY,
    head: [
      [
        '#',
        'Employee',
        'Client',
        'Pds',
        ...columns.map((column) => shortLabel(meta.labels[column])),
        'Total',
      ],
    ],
    body: rows.map((row, index) => [
      index + 1,
      row.employee_name,
      row.client_name || '—',
      row.periods,
      ...columns.map((column) => money(row.amounts[column])),
      money(row.total),
    ]),
    foot: [
      [
        { content: `TOTAL — ${totals.employees} employee(s)`, colSpan: 4 },
        ...columns.map((column) => money(totals.amounts[column])),
        money(totals.total),
      ],
    ],
    styles: { font: 'courier', fontSize: 6.5, cellPadding: 1.2, overflow: 'linebreak' },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 6 },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'right' },
      1: { cellWidth: 44 },
      2: { cellWidth: 30 },
      3: { cellWidth: 10, halign: 'right' },
    },
    // Everything after the fixed four is a figure.
    didParseCell: (data) => {
      if (data.column.index >= 4) data.cell.styles.halign = 'right'
    },
  })

  let y = doc.lastAutoTable.finalY + 7

  doc.setFont('courier', 'normal')
  doc.setFontSize(7.5)
  doc.text(
    `Tardiness over the same period: PHP ${money(totals.tardiness)}. It is excluded from the `
      + 'totals above — it reduces net pay but is not collected toward anything.',
    14,
    y,
  )
  y += 4.5
  doc.text(
    `Total taken from pay including tardiness: PHP ${money(totals.total_deductions)}.`,
    14,
    y,
  )

  drawPageNumbers(doc, 'Columns with no deductions in this period are omitted.')
  doc.save(`deductions-${meta.from}-to-${meta.to}.pdf`)
}

export async function generateDeductionLedgerExcel({ rows, totals, meta, scope }) {
  // Excel keeps every column, zero or not: a spreadsheet gets filtered and
  // pivoted, and a column that vanishes depending on the data breaks that.
  const columns = meta.columns

  const sheet = [
    [COMPANY_NAME],
    ['Deductions by Employee'],
    [`Coverage: ${meta.from} to ${meta.to}`],
    [`Scope: ${scope || 'All employees'}`],
    [],
    [
      '#',
      'ID',
      'Employee',
      'Position',
      'Client',
      'Department',
      'Periods',
      ...columns.map((column) => meta.labels[column]),
      'Total collected',
      'Tardiness',
      'Total taken from pay',
    ],
  ]

  rows.forEach((row, index) => {
    sheet.push([
      index + 1,
      row.employee_code || '',
      row.employee_name,
      row.position || '',
      row.client_name || '',
      row.department_location || '',
      row.periods,
      ...columns.map((column) => numeric(row.amounts[column])),
      numeric(row.total),
      numeric(row.tardiness),
      numeric(row.total_deductions),
    ])
  })

  sheet.push([])
  sheet.push([
    '',
    '',
    `TOTAL — ${totals.employees} employee(s)`,
    '',
    '',
    '',
    '',
    ...columns.map((column) => numeric(totals.amounts[column])),
    numeric(totals.total),
    numeric(totals.tardiness),
    numeric(totals.total_deductions),
  ])

  await downloadSheet({
    rows: sheet,
    widths: [5, 12, 28, 20, 20, 20, 8, ...columns.map(() => 14), 16, 12, 18],
    sheetName: 'Deductions',
    fileName: `deductions-${meta.from}-to-${meta.to}.xlsx`,
  })
}

/**
 * One employee's deductions period by period, with the running total that
 * answers "how much had been collected by this date".
 */
export function generateDeductionDetailPDF({ employeeName, rows, running, meta }) {
  const doc = new jsPDF('l', 'mm', 'legal')

  // Only the types this employee actually had something taken for.
  const columns = meta.columns.filter((column) => (running[column] ?? 0) !== 0)

  const startY = drawLetterhead(doc, {
    title: 'Deduction history',
    lines: [
      `Employee: ${employeeName}`,
      `Coverage: ${meta.from} to ${meta.to}`,
      'Each figure is the amount taken that period; the running total follows it in brackets.',
    ],
  })

  autoTable(doc, {
    startY,
    head: [['Pay period', 'Status', ...columns.map((column) => meta.labels[column]), 'Period total']],
    body: rows.map((row) => [
      `${row.pay_period_start} — ${row.pay_period_end}`,
      row.status,
      ...columns.map(
        (column) => `${money(row.amounts[column])} (${money(row.running[column])})`,
      ),
      money(row.period_total),
    ]),
    foot: [
      [
        { content: 'COLLECTED IN TOTAL', colSpan: 2 },
        ...columns.map((column) => money(running[column])),
        money(Object.values(running).reduce((sum, value) => sum + value, 0)),
      ],
    ],
    styles: { font: 'courier', fontSize: 7, cellPadding: 1.3 },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 6.5 },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
    didParseCell: (data) => {
      if (data.column.index >= 2) data.cell.styles.halign = 'right'
    },
  })

  drawPageNumbers(doc, 'Running totals are cumulative within the coverage period only.')
  doc.save(`deductions-${employeeName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`)
}
