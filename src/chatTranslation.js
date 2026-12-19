import { modelLanguageCodes } from './translationLanguages.js'

async function requestTranslation(direction, text, locale, signal) {
  if (locale === 'en') return text

  const languageCode = modelLanguageCodes[locale]
  if (!languageCode) {
    throw new Error(`No translation language code is configured for "${locale}".`)
  }

  const toEnglish = direction === 'toEnglish'
  const response = await fetch(
    toEnglish ? '/api/translation/to-english' : '/api/translation/translate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toEnglish
        ? { text, source_language: languageCode }
        : { text, target_language: languageCode }),
      signal
    }
  )

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The translation service returned invalid JSON.')
  }

  if (!response.ok) {
    throw new Error(result?.error || `The translation service returned HTTP ${response.status}.`)
  }
  if (typeof result?.translation !== 'string' || !result.translation.trim()) {
    throw new Error('The translation service returned an invalid translation.')
  }

  return result.translation.trim()
}

export function translateToEnglish(text, locale, signal) {
  return requestTranslation('toEnglish', text, locale, signal)
}

export function translateToIndic(text, locale, signal) {
  return requestTranslation('toIndic', text, locale, signal)
}
