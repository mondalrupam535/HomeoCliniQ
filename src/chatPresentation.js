const choiceInstructions = /\s*Choose any that apply(?:\s*,?\s*or answer in your own words)?\s*:\s*/i

export function getQuestionDisplayText(question) {
  const text = typeof question?.text === 'string' ? question.text.trim() : ''
  const match = choiceInstructions.exec(text)
  return match ? text.slice(0, match.index).trim() : text
}

export function getQuestionSuggestions(question) {
  const questionId = typeof question?.question_id === 'string' ? question.question_id : ''
  const text = typeof question?.text === 'string' ? question.text : ''
  if (/\b(emergency|urgent|immediate danger|safety)\b/i.test(text)) {
    return ['Yes', 'No', 'Not sure']
  }

  const choiceList = text.match(/Choose any that apply(?:\s*,?\s*or answer in your own words)?\s*:\s*([\s\S]*)$/i)?.[1]
  if (choiceList) {
    const choices = choiceList.includes('|')
      ? choiceList.split('|')
      : choiceList.split(/,|\bor\b|\band\b/i)
    const suggestions = uniqueSuggestions(choices)
    if (suggestions.length >= 2) return suggestions
  }

  const examples = text.match(/(?:such as|for example|including|e\.g\.)\s*(.+?)(?:[?.]|$)/i)?.[1]
  if (examples) {
    const choices = examples.split(/,|\bor\b|\band\b/i)
    const suggestions = uniqueSuggestions(choices)
      .filter(choice => choice.length < 60)
    if (suggestions.length >= 2 && suggestions.length <= 6) return suggestions
  }

  const suggestionsByQuestionId = {
    intake_gender: ['Woman', 'Man', 'Non-binary', 'Prefer not to say'],
    timeline_onset_pattern: ['Suddenly', 'Gradually', 'Not sure'],
    timeline_course: ['Getting better', 'Getting worse', 'Staying about the same'],
    timeline_frequency: ['All the time', 'It comes and goes'],
    symptom_spread: ['Yes, it spreads', 'No, it stays here', 'Not sure'],
    symptom_severity_change: ['Getting worse', 'Getting better', 'About the same', 'Not sure']
  }
  if (suggestionsByQuestionId[questionId]) return suggestionsByQuestionId[questionId]

  if (questionId === 'symptom_location') {
    return /\b(head|headache|migraine|temple)\b/i.test(text)
      ? ['Temples', 'Forehead', 'Upper head', 'Back of the head', 'Around the eyes', 'Other area']
      : ['Head', 'Chest', 'Abdomen', 'Back', 'Joints', 'Other area']
  }

  if (questionId === 'symptom_severity' || /\b(how severe|severity|how intense|how bad|how bothersome)\b/i.test(text)) {
    return ['Mild', 'Moderate', 'Severe', 'Not sure']
  }
  if (/\b^(?:do|does|did|is|are|was|were|have|has|can|could|would)\b/i.test(text)) {
    return ['Yes', 'No', 'Not sure']
  }
  return []
}

export function getLiveReplyText(reply) {
  return reply.summary
    ? 'Interview complete. Your case summary is saved in Chat history.'
    : reply.text
}

export function isRawCompletionSummaryMessage(message) {
  return message.role === 'assistant'
    && typeof message.content === 'string'
    && message.content.startsWith('Interview complete. Case summary (not a diagnosis):')
}

function uniqueSuggestions(choices) {
  const normalized = choices
    .map(choice => choice.trim().replace(/[?.]\s*$/, '').replace(/^(?:it|the problem|the symptom)\s+/i, ''))
    .filter(Boolean)
    .map(choice => choice[0].toUpperCase() + choice.slice(1))
  return [...new Set(normalized)]
}
