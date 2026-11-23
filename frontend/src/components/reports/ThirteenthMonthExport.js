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
 * 13th month pay, as a payout sheet.
 *
 * The columns show the whole computation rather than just the answer: basic
 * pay earned, tardiness taken off, the resulting basis and then the division by
 * twelve. An employee querying their figure can be shown exactly where it came
 * from, and an auditor can check it without opening the system.
 */

const columns = (deductTardiness) =>
  [
    { header: '#', width: 8 },
    { header: 'ID', width: 18 },
    { header: 'Employee', width: 48 },
    { header: 'Position', width: 32 },
    { header: 'Client', width: 32 },
    { header: 'Mos', width: 10 },
    { header: 'Basic Earned', width: 26 },
    deductTardiness ? { header: 'Less Tardy', width: 22 } : null,
    { header: 'Basis', width: 26 },
    { header: '13th Month', width: 26 },
  ].filter(Boolean)

const bodyRow = (row, index, deductTardiness) =>
  [
    index + 1,
    row.employee_code || '—',
    row.employee_name,
    row.position || '—',
    row.client_name || '—',
    // Flagged so a part-year figure does not read as an error.
    row.is_partial_year ? `${row.months_covered}*` : row.months_covered,
    money(row.basic_earned),
    deductTardiness ? money(row.tardiness) : null,
    money(row.basis),
    money(row.thirteenth_month),
  ].filter((cell) => cell !== null)

export function generateThirteenthMonthPDF({ rows, totals, meta, scope }) {
  const doc = new jsPDF('l', 'mm', 'legal')
  const deductTardiness = meta.deduct_tardiness

  const startY = drawLetterhead(doc, {
    title: `13th Month Pay — ${meta.year}`,
    lines: [
      `Scope: ${scope || 'All employees'}`,
      `Basis: ${meta.basis} Divided by ${meta.divisor} as required by PD 851.`,
      `Payable on or before ${meta.pay_on_or_before}.`,
    ],
  })

  const headers = columns(deductTardiness)

  autoTable(doc, {
    startY,
    head: [headers.map((column) => column.header)],
    body: rows.map((row, index) => bodyRow(row, index, deductTardiness)),
    foot: [
      [
        { content: `TOTAL — ${totals.employees} employee(s)`, colSpan: 6 },
        money(totals.basic_earned),
        deductTardiness ? money(totals.tardiness) : null,
        money(totals.basis),
        money(totals.thirteenth_month),
      ].filter((cell) => cell !== null),
    ],
    styles: { font: 'courier', fontSize: 7, cellPadding: 1.4 },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(
      headers.map((column, index) => [
        index,
        {
          cellWidth: column.width,
          // Everything from "Mos" rightwards is a figure.
          halign: index >= 5 ? 'right' : 'left',
        },
      ]),
    ),
  })

  let y = doc.lastAutoTable.finalY + 8

  doc.setFont('courier', 'normal')
  doc.setFontSize(7.5)

  if (totals.partial_year > 0) {
    doc.text(
      `* ${totals.partial_year} employee(s) worked part of the year. Their figure is a `
        + 'proportionate share: total basic pay earned divided by 12, never by the months worked.',
      14,
      y,
    )
    y += 5
  }

  if (totals.taxable > 0) {
    doc.text(
      `${totals.taxable} employee(s) exceed the PHP ${money(meta.tax_exempt_ceiling)} `
        + 'tax-exempt ceiling for 13th month pay and other benefits. Withholding on the excess '
        + 'is not computed here.',
      14,
      y,
    )
    y += 5
  }

  // Signature block, kept on a page that can hold it — a cut-off "Checked by"
  // is how a payout sheet ends up unsigned.
  const SIGNATURE_HEIGHT = 34
  if (y + SIGNATURE_HEIGHT > doc.internal.pageSize.getHeight() - 14) {
    doc.addPage()
    y = 24
  }

  const pageWidth = doc.internal.pageSize.getWidth()
  const columnWidth = (pageWidth - 28) / 3

  doc.setFontSize(8)
  ;['Prepared by', 'Checked by', 'Approved by'].forEach((label, index) => {
    const x = 14 + columnWidth * index
    doc.line(x, y + 14, x + columnWidth - 12, y + 14)
    doc.text(label, x, y + 19)
  })

  drawPageNumbers(doc, 'Computed from processed payroll records.')
  doc.save(`13th-month-${meta.year}.pdf`)
}

export async function generateThirteenthMonthExcel({ rows, totals, meta, scope }) {
  const deductTardiness = meta.deduct_tardiness

  const sheet = [
    [COMPANY_NAME],
    [`13th Month Pay — ${meta.year}`],
    [`Scope: ${scope || 'All employees'}`],
    [meta.basis, `Divided by ${meta.divisor} (PD 851)`],
    [`Payable on or before ${meta.pay_on_or_before}`],
    [],
    [
      '#',
      'ID',
      'Employee',
      'Position',
      'Client',
      'Department',
      'Periods',
      'Months',
      'Part year',
      'Basic earned',
      'Tardiness',
      'Basis',
      '13th month',
      'Over tax-exempt ceiling',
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
      row.months_covered,
      row.is_partial_year ? 'Yes' : 'No',
      numeric(row.basic_earned),
      numeric(row.tardiness),
      numeric(row.basis),
      numeric(row.thirteenth_month),
      row.is_taxable ? numeric(row.taxable_excess) : 0,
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
    '',
    '',
    numeric(totals.basic_earned),
    numeric(totals.tardiness),
    numeric(totals.basis),
    numeric(totals.thirteenth_month),
    '',
  ])

  // Not folded into the deduction column above: tardiness is only part of the
  // basis when the report was run that way.
  if (!deductTardiness) {
    sheet.push([])
    sheet.push(['Note: tardiness was NOT deducted from the basis for this run.'])
  }

  await downloadSheet({
    rows: sheet,
    widths: [5, 12, 28, 20, 20, 20, 9, 9, 10, 15, 13, 15, 15, 20],
    sheetName: `13th Month ${meta.year}`,
    fileName: `13th-month-${meta.year}.xlsx`,
  })
}
