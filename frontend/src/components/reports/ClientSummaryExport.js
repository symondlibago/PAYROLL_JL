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
 * A year of payroll summarised per client.
 *
 * The headline column is total cost — gross pay plus the employer's own SSS,
 * PhilHealth and Pag-IBIG contributions — because that is what a deployment
 * actually costs. Net pay is what the employee receives and is the wrong figure
 * to bill from; gross alone still misses the employer share, which is paid on
 * top and never comes out of anybody's pay.
 */

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const monthLabel = (month) => MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month

export function generateClientSummaryPDF({ rows, totals, meta, includeMonthly = true }) {
  const doc = new jsPDF('l', 'mm', 'legal')

  const startY = drawLetterhead(doc, {
    title: `Yearly Summary by Client — ${meta.year}`,
    lines: [
      `${totals.clients} client(s), ${totals.records} payroll record(s).`,
      'Total cost is gross pay plus the employer share of SSS, PhilHealth and Pag-IBIG.',
    ],
  })

  autoTable(doc, {
    startY,
    head: [
      [
        '#',
        'Client',
        'Head',
        'Records',
        'Basic',
        'OT',
        'Holiday',
        'Night Diff',
        'Allow/ECOLA',
        'Gross',
        'Deductions',
        'Net Pay',
        'Employer Share',
        'Total Cost',
        'Per Head',
      ],
    ],
    body: rows.map((row, index) => [
      index + 1,
      row.client_name,
      row.headcount,
      row.records,
      money(row.earnings.basic_salary),
      money(row.earnings.overtime_pay),
      money(row.earnings.holiday_pay),
      money(row.earnings.night_diff_pay),
      money(
        row.earnings.allowance_amount
          + row.earnings.ecola
          + row.earnings.adjustment_1
          + row.earnings.adjustment_2,
      ),
      money(row.gross_pay),
      money(row.total_deductions),
      money(row.net_pay),
      money(row.employer_share_total),
      money(row.total_cost),
      money(row.average_cost_per_head),
    ]),
    foot: [
      [
        { content: 'TOTAL', colSpan: 2 },
        totals.headcount,
        totals.records,
        '',
        '',
        '',
        '',
        '',
        money(totals.gross_pay),
        money(totals.total_deductions),
        money(totals.net_pay),
        money(totals.employer_share_total),
        money(totals.total_cost),
        '',
      ],
    ],
    styles: { font: 'courier', fontSize: 6.5, cellPadding: 1.2, overflow: 'linebreak' },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 6 },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'right' },
      1: { cellWidth: 42 },
    },
    didParseCell: (data) => {
      if (data.column.index >= 2) data.cell.styles.halign = 'right'
    },
  })

  doc.setFont('courier', 'normal')
  doc.setFontSize(7.5)
  doc.text(
    'Head counts are per client, so somebody deployed to two clients during the year is '
      + 'counted once for each.',
    14,
    doc.lastAutoTable.finalY + 6,
  )

  if (includeMonthly) {
    for (const client of rows) {
      if (!client.months?.length) continue

      doc.addPage()
      const y = drawLetterhead(doc, {
        title: `${client.client_name} — ${meta.year} by month`,
        lines: [
          `${client.headcount} employee(s) · total cost PHP ${money(client.total_cost)}`,
        ],
      })

      autoTable(doc, {
        startY: y,
        head: [['Month', 'Head', 'Gross', 'Net Pay', 'Employer Share', 'Total Cost']],
        body: client.months.map((month) => [
          monthLabel(month.month),
          month.headcount,
          money(month.gross_pay),
          money(month.net_pay),
          money(month.employer_share),
          money(month.total_cost),
        ]),
        foot: [
          [
            'YEAR',
            client.headcount,
            money(client.gross_pay),
            money(client.net_pay),
            money(client.employer_share_total),
            money(client.total_cost),
          ],
        ],
        styles: { font: 'courier', fontSize: 8, cellPadding: 1.6, halign: 'right' },
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'left', cellWidth: 26 } },
      })
    }
  }

  drawPageNumbers(doc, 'Computed from processed payroll records.')
  doc.save(`client-summary-${meta.year}.pdf`)
}

export async function generateClientSummaryExcel({ rows, totals, meta }) {
  const summary = [
    [COMPANY_NAME],
    [`Yearly Summary by Client — ${meta.year}`],
    ['Total cost = gross pay + employer share of SSS, PhilHealth and Pag-IBIG'],
    [],
    [
      '#',
      'Client',
      'Headcount',
      'Records',
      'Basic',
      'Holiday',
      'Night differential',
      'Overtime',
      'Allowance',
      'ECOLA',
      'Adjustment 1',
      'Adjustment 2',
      'Gross pay',
      'Tardiness',
      'Total deductions',
      'Net pay',
      'SSS employer',
      'PhilHealth employer',
      'Pag-IBIG employer',
      'Employer share total',
      'Total cost',
      'Cost per head',
    ],
  ]

  rows.forEach((row, index) => {
    summary.push([
      index + 1,
      row.client_name,
      row.headcount,
      row.records,
      numeric(row.earnings.basic_salary),
      numeric(row.earnings.holiday_pay),
      numeric(row.earnings.night_diff_pay),
      numeric(row.earnings.overtime_pay),
      numeric(row.earnings.allowance_amount),
      numeric(row.earnings.ecola),
      numeric(row.earnings.adjustment_1),
      numeric(row.earnings.adjustment_2),
      numeric(row.gross_pay),
      numeric(row.late_deduction),
      numeric(row.total_deductions),
      numeric(row.net_pay),
      numeric(row.employer_shares.sss_employer_share),
      numeric(row.employer_shares.philhealth_employer_share),
      numeric(row.employer_shares.pagibig_employer_share),
      numeric(row.employer_share_total),
      numeric(row.total_cost),
      numeric(row.average_cost_per_head),
    ])
  })

  summary.push([])
  summary.push([
    '',
    'TOTAL',
    totals.headcount,
    totals.records,
    ...Array(8).fill(''),
    numeric(totals.gross_pay),
    '',
    numeric(totals.total_deductions),
    numeric(totals.net_pay),
    '',
    '',
    '',
    numeric(totals.employer_share_total),
    numeric(totals.total_cost),
    '',
  ])

  // The monthly series goes on the same sheet below the summary rather than in
  // a second sheet, so one filter covers the whole year's shape per client.
  summary.push([])
  summary.push([])
  summary.push(['MONTH BY MONTH'])
  summary.push(['Client', 'Month', 'Headcount', 'Gross pay', 'Net pay', 'Employer share', 'Total cost'])

  for (const client of rows) {
    for (const month of client.months ?? []) {
      summary.push([
        client.client_name,
        month.month,
        month.headcount,
        numeric(month.gross_pay),
        numeric(month.net_pay),
        numeric(month.employer_share),
        numeric(month.total_cost),
      ])
    }
  }

  await downloadSheet({
    rows: summary,
    widths: [5, 26, 11, 9, ...Array(18).fill(14)],
    sheetName: `Clients ${meta.year}`,
    fileName: `client-summary-${meta.year}.xlsx`,
  })
}
