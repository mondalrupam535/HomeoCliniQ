import { jsPDF } from 'jspdf'
import { parseCaseSummary } from './caseSummary.js'

export function createCaseSummaryPdf(summary, { createdAt } = {}) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const sections = parseCaseSummary(summary)
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 17
  const contentWidth = pageWidth - margin * 2 - 6
  const bottomLimit = pageHeight - 22
  let y = 22

  pdf.setProperties({
    title: 'HomeoCliniQ Patient Case Summary',
    subject: 'Patient-provided case notes for clinician review'
  })
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(18)
  pdf.setTextColor(38, 81, 83)
  pdf.text('HomeoCliniQ | Patient Case Summary', margin, y)
  y += 8
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(96, 123, 121)
  pdf.text('For clinician review - not a diagnosis', margin, y)
  if (createdAt) {
    y += 6
    pdf.text(`Interview date: ${new Date(createdAt).toLocaleDateString()}`, margin, y)
  }
  y += 8
  pdf.setDrawColor(207, 226, 218)
  pdf.line(margin, y, pageWidth - margin, y)
  y += 9

  const startContinuedPage = () => {
    pdf.addPage()
    y = 20
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(38, 81, 83)
    pdf.text('HomeoCliniQ | Patient Case Summary (continued)', margin, y)
    y += 10
  }

  sections.forEach(section => {
    if (y + 16 > bottomLimit) startContinuedPage()

    pdf.setFillColor(236, 245, 241)
    pdf.roundedRect(margin, y - 4, pageWidth - margin * 2, 8, 2, 2, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(44, 104, 96)
    pdf.text(section.title, margin + 3, y + 1)
    y += 10

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.setTextColor(67, 83, 82)
    const lines = pdf.splitTextToSize(section.content, contentWidth)
    lines.forEach(line => {
      if (y + 5 > bottomLimit) startContinuedPage()
      pdf.text(line, margin + 3, y)
      y += 4.8
    })
    y += 4
  })

  const pageCount = pdf.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page)
    pdf.setDrawColor(224, 234, 230)
    pdf.line(margin, pageHeight - 15, pageWidth - margin, pageHeight - 15)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(112, 132, 130)
    pdf.text('Private patient information | Not a diagnosis', margin, pageHeight - 9)
    pdf.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' })
  }

  return pdf.output('blob')
}
