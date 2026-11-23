/**
 * Shared furniture for the cross-period reports.
 *
 * The five per-period generators (PayrollSheetPDF, ContributionsPDF and the
 * rest) each carry their own copy of the company name and address. That is not
 * changed here — those figures are being verified separately — but the reports
 * added since read theirs from this one place, so there is somewhere obvious to
 * fold the rest into once the details are confirmed.
 */

export const COMPANY_NAME = 'AMAVI CORP.'
export const COMPANY_ADDRESS =
  '5TH FLR., PRINCE PADI BLDG., MABULAY SUBD., LUNA ST., CAGAYAN DE ORO'

/** Peso amount for a PDF cell: grouped thousands, always two decimals. */
export const money = (value) =>
  (Number(value) || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

/** A number Excel will treat as a number, not as text. */
export const numeric = (value) => Math.round((Number(value) || 0) * 100) / 100

export const today = () => new Date().toLocaleDateString('en-PH')

/**
 * Draw the company letterhead and report title, and say where the body starts.
 *
 * @param {import('jspdf').jsPDF} doc
 * @param {{title: string, lines?: string[]}} options
 * @returns {number} The y position the first table should start at.
 */
export function drawLetterhead(doc, { title, lines = [] }) {
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFont('courier', 'bold')
  doc.setFontSize(14)
  doc.text(COMPANY_NAME, pageWidth / 2, 15, { align: 'center' })

  doc.setFont('courier', 'normal')
  doc.setFontSize(9)
  doc.text(COMPANY_ADDRESS, pageWidth / 2, 20, { align: 'center' })

  doc.setFont('courier', 'bold')
  doc.setFontSize(12)
  doc.text(title.toUpperCase(), pageWidth / 2, 29, { align: 'center' })

  doc.setFont('courier', 'normal')
  doc.setFontSize(8)

  let y = 37
  for (const line of lines) {
    doc.text(line, 14, y)
    y += 4.5
  }

  // Generated-on is on the right of the first line, where it does not compete
  // with the report's own scope lines.
  doc.text(`Generated: ${today()}`, pageWidth - 14, 37, { align: 'right' })

  return y + 2
}

/**
 * Footer applied to every page: a page number, and a note that the figures come
 * from payroll already processed rather than from a fresh computation.
 */
export function drawPageNumbers(doc, note) {
  const pageCount = doc.internal.getNumberOfPages()
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page)
    doc.setFont('courier', 'normal')
    doc.setFontSize(7)

    if (note) doc.text(note, 14, pageHeight - 8)

    doc.text(`Page ${page} of ${pageCount}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    })
  }
}

/**
 * Write an array-of-arrays to a single-sheet workbook and download it.
 *
 * The spreadsheet library is imported here rather than at the top of the file,
 * so that choosing PDF does not also download ~400 KB of Excel code that will
 * never run. The two export paths now pull in only what each one needs.
 *
 * @param {object} options
 * @param {unknown[][]} options.rows
 * @param {number[]} [options.widths] Column widths, in characters.
 * @param {string} options.sheetName
 * @param {string} options.fileName
 */
export async function downloadSheet({ rows, widths, sheetName, fileName }) {
  const XLSX = await import('xlsx')

  const sheet = XLSX.utils.aoa_to_sheet(rows)

  if (widths) {
    sheet['!cols'] = widths.map((width) => ({ wch: width }))
  }

  const book = XLSX.utils.book_new()
  // Excel refuses a sheet name over 31 characters or containing []:*?/\
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31))
  XLSX.writeFile(book, fileName)
}
