const sectionMarker = /(Patient Profile|Safety Screening|Reported Symptoms|Case Timeline Anchor|Duration Noted|Frequency Noted|Course|Locations Noted|Severity\s*\/\s*Intensity Noted|Sensation\s*\/\s*Character Noted|Interview coverage(?:\s*\([^)]*\))?|Chief Complaint & Closing Notes|Additional History for Clinician|Symptom Details\s*[—-]\s*[^:\n]+|Note)\s*:/gi

const overviewFields = [
  [/^Reported Symptoms$/i, 'Reported symptoms'],
  [/^Case Timeline Anchor$/i, 'Case timeline'],
  [/^Duration Noted$/i, 'Duration'],
  [/^Frequency Noted$/i, 'Frequency'],
  [/^Course$/i, 'Course'],
  [/^Locations Noted$/i, 'Locations'],
  [/^Severity\s*\/\s*Intensity Noted$/i, 'Severity / intensity'],
  [/^Sensation\s*\/\s*Character Noted$/i, 'Sensation / character'],
  [/^Interview coverage/i, 'Interview coverage']
]

function cleanSummaryText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/={3,}/g, '\n')
    .replace(/PATIENT CASE-TAKING SUMMARY(?:\s*\([^)]*\))?/gi, '')
    .trim()
}

function normalizeSectionContent(value, isPatientProfile = false) {
  let content = value
    .replace(/^\s*[:|]+\s*/, '')
    .replace(/\s*-\s+(?=[A-Z])/g, '\n- ')
    .replace(/\s+(Patient|Answer):\s*/g, '\n$1: ')

  if (isPatientProfile) content = content.replace(/\s*\|\s*/g, '\n')

  return content
    .split(/\n+/)
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

function getSectionTitle(label) {
  if (/^Note$/i.test(label)) return 'Important note'
  if (/^Chief Complaint/i.test(label)) return 'Chief complaint'
  if (/^Additional History/i.test(label)) return 'Additional history'
  if (/^Symptom Details/i.test(label)) {
    return label.replace(/^Symptom Details/i, 'Symptom details').replace(/\s*[—-]\s*/, ' - ').replace(/\s+/g, ' ').trim()
  }
  const knownTitles = {
    'Patient Profile': 'Patient profile',
    'Safety Screening': 'Safety screening'
  }
  return knownTitles[label] || label
}

export function parseCaseSummary(summary) {
  const text = cleanSummaryText(summary)
  const matches = Array.from(text.matchAll(sectionMarker))
  if (!matches.length) {
    return text ? [{ title: 'Case notes', content: text }] : []
  }

  const sections = []
  const overview = []

  matches.forEach((match, index) => {
    const label = match[1].replace(/\s+/g, ' ').trim()
    const start = match.index + match[0].length
    const end = matches[index + 1]?.index ?? text.length
    const content = normalizeSectionContent(text.slice(start, end), /^Patient Profile$/i.test(label))
    if (!content) return

    const overviewField = overviewFields.find(([pattern]) => pattern.test(label))
    if (overviewField) {
      overview.push(`${overviewField[1]}: ${content.replace(/\n/g, ' ')}`)
    } else {
      sections.push({ title: getSectionTitle(label), content })
    }

    if (overview.length && (!matches[index + 1] || !overviewFields.some(([pattern]) => pattern.test(matches[index + 1][1])))) {
      sections.push({ title: 'Case overview', content: overview.join('\n') })
      overview.length = 0
    }
  })

  if (overview.length) sections.push({ title: 'Case overview', content: overview.join('\n') })
  return sections.length ? sections : [{ title: 'Case notes', content: text }]
}
