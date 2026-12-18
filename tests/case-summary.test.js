import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCaseSummary } from '../src/caseSummary.js'
import { createCaseSummaryPdf } from '../src/caseSummaryPdf.js'

const sampleSummary = [
  'PATIENT CASE-TAKING SUMMARY',
  'Patient Profile: Name: Demo Patient | Age: 23 | Gender: Prefer not to say',
  'Safety Screening: No immediate emergency reported.',
  'Reported Symptoms: headache',
  'Case Timeline Anchor: two days',
  'Duration Noted: two days',
  'Chief Complaint & Closing Notes: - Mild headache for two days. Patient: No other concerns.',
  'Additional History for Clinician: - Any nausea? Patient: None.',
  'Symptom Details - headache: - Where is it? Patient: Forehead.',
  'Note: These are patient-reported notes, not a diagnosis.'
].join(' ')

test('organizes generated case summaries into readable clinical sections', () => {
  const sections = parseCaseSummary(sampleSummary)

  assert.deepEqual(sections.map(section => section.title), [
    'Patient profile',
    'Safety screening',
    'Case overview',
    'Chief complaint',
    'Additional history',
    'Symptom details - headache',
    'Important note'
  ])
  assert.match(sections[0].content, /Name: Demo Patient\nAge: 23/)
  assert.match(sections[2].content, /Reported symptoms: headache\nCase timeline: two days/)
  assert.match(sections[3].content, /Mild headache for two days\.\nPatient: No other concerns\./)
})

test('preserves summaries that do not match the known section labels', () => {
  assert.deepEqual(parseCaseSummary('Unrecognized but important clinician notes.'), [
    { title: 'Case notes', content: 'Unrecognized but important clinician notes.' }
  ])
})

test('creates a valid PDF blob from the structured summary', async () => {
  const pdf = createCaseSummaryPdf(sampleSummary, { createdAt: '2026-12-18T00:00:00.000Z' })
  const bytes = new Uint8Array(await pdf.arrayBuffer())

  assert.equal(pdf.type, 'application/pdf')
  assert.match(new TextDecoder().decode(bytes.slice(0, 8)), /^%PDF-/)
  assert.ok(bytes.length > 1000)
})
