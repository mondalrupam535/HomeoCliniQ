import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  getLiveReplyText,
  getQuestionDisplayText,
  getQuestionSuggestions,
  isRawCompletionSummaryMessage
} from '../src/chatPresentation.js'

test('moves pipe-separated answer choices out of the question into suggestion cards', () => {
  const question = {
    question_id: 'symptom_spread',
    text: 'Is the pain on one side? Choose any that apply, or answer in your own words: Left side | Right side | Both sides equally | Radiates / spreads | Stays in one spot | None of these'
  }

  assert.equal(getQuestionDisplayText(question), 'Is the pain on one side?')
  assert.deepEqual(getQuestionSuggestions(question), [
    'Left side',
    'Right side',
    'Both sides equally',
    'Radiates / spreads',
    'Stays in one spot',
    'None of these'
  ])
})

test('preserves ordinary question text and emergency suggestions', () => {
  const emergencyQuestion = {
    question_id: 'safety_screen',
    text: 'Is this an immediate emergency? Choose any that apply, or answer in your own words: Yes | No | Not sure'
  }

  assert.equal(getQuestionDisplayText(emergencyQuestion), 'Is this an immediate emergency?')
  assert.deepEqual(getQuestionSuggestions(emergencyQuestion), ['Yes', 'No', 'Not sure'])
})

test('shows a completion notice live while leaving the full summary available for history', () => {
  const reply = { text: 'Full case summary', summary: 'Full case summary' }

  assert.equal(getLiveReplyText(reply), 'Interview complete. Your case summary is saved in Chat history.')
  assert.equal(reply.summary, 'Full case summary')
})

test('identifies legacy transcript rows that duplicate the structured case summary', () => {
  assert.equal(isRawCompletionSummaryMessage({
    role: 'assistant',
    content: 'Interview complete. Case summary (not a diagnosis):\n\nFull summary'
  }), true)
  assert.equal(isRawCompletionSummaryMessage({
    role: 'assistant',
    content: 'Interview complete. Your case summary is saved in Chat history.'
  }), false)
  assert.equal(isRawCompletionSummaryMessage({
    role: 'patient',
    content: 'Interview complete. Case summary (not a diagnosis):'
  }), false)
})
