import { cloneElement, isValidElement, useEffect, useMemo, useRef, useState } from 'react'
import { languages } from './content.js'
import './localization.css'

const translatedAttributes = ['aria-label', 'placeholder', 'title']
const cachePrefix = 'homeocliniq-ui-translations-v1:'
const requestBatchLimit = 16
const modelLanguageCodes = {
  as: 'asm_Beng',
  bn: 'ben_Beng',
  brx: 'brx_Deva',
  doi: 'doi_Deva',
  gu: 'guj_Gujr',
  hi: 'hin_Deva',
  kn: 'kan_Knda',
  ks: 'kas_Arab',
  kok: 'gom_Deva',
  mai: 'mai_Deva',
  ml: 'mal_Mlym',
  mni: 'mni_Mtei',
  mr: 'mar_Deva',
  ne: 'npi_Deva',
  or: 'ory_Orya',
  pa: 'pan_Guru',
  sa: 'san_Deva',
  sat: 'sat_Olck',
  sd: 'snd_Arab',
  ta: 'tam_Taml',
  te: 'tel_Telu',
  ur: 'urd_Arab'
}
const preservedPhrases = new Set(['HomeoClini', 'Q', 'RX', 'PDF', 'JPG', 'AM', 'RS', 'AP', 'MD', 'KR'])
const pendingTranslations = new Map()

function getPendingTranslations(locale) {
  if (!pendingTranslations.has(locale)) pendingTranslations.set(locale, new Set())
  return pendingTranslations.get(locale)
}

function readCache(locale) {
  try {
    const stored = window.localStorage.getItem(`${cachePrefix}${locale}`)
    if (!stored) return {}
    const parsed = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('The saved translation cache has an invalid format.')
    }
    return parsed
  } catch (error) {
    console.warn('Could not read the local UI translation cache.', error)
    return {}
  }
}

function writeCache(locale, translations) {
  try {
    window.localStorage.setItem(`${cachePrefix}${locale}`, JSON.stringify(translations))
  } catch (error) {
    console.warn('Could not save the local UI translation cache.', error)
  }
}

function collectPhrases(node, phrases) {
  if (typeof node === 'string') {
    const phrase = node.trim()
    if (
      phrase.length > 2
      && !preservedPhrases.has(phrase)
      && !phrase.includes('@')
      && /[A-Za-z]/.test(phrase)
    ) {
      phrases.add(phrase)
    }
    return
  }
  if (Array.isArray(node)) {
    node.forEach(child => collectPhrases(child, phrases))
    return
  }
  if (!isValidElement(node) || node.props['data-preserve-text'] !== undefined) return

  translatedAttributes.forEach(attribute => {
    const value = node.props[attribute]
    if (typeof value === 'string') collectPhrases(value, phrases)
  })
  if (node.props.children !== undefined) collectPhrases(node.props.children, phrases)
}

function preserveWhitespace(value, translated) {
  const leadingSpace = value.match(/^\s*/)[0]
  const trailingSpace = value.match(/\s*$/)[0]
  return `${leadingSpace}${translated}${trailingSpace}`
}

function translateValue(value, locale, translations) {
  if (typeof value === 'string') {
    const phrase = value.trim()
    const translated = translations[phrase]
    return translated ? preserveWhitespace(value, translated) : value
  }
  if (Array.isArray(value)) return value.map(item => translateValue(item, locale, translations))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, translateValue(item, locale, translations)])
    )
  }
  return value
}

function localizeNode(node, locale, translations) {
  if (typeof node === 'string') return translateValue(node, locale, translations)
  if (Array.isArray(node)) return node.map(child => localizeNode(child, locale, translations))
  if (!isValidElement(node) || node.props['data-preserve-text'] !== undefined) return node

  const props = {}
  translatedAttributes.forEach(attribute => {
    const value = node.props[attribute]
    if (typeof value === 'string') props[attribute] = translateValue(value, locale, translations)
  })
  if (node.props.children === undefined) return cloneElement(node, props)

  const children = localizeNode(node.props.children, locale, translations)
  if (Array.isArray(children)) return cloneElement(node, props, ...children)
  return cloneElement(node, props, children)
}

export function localizeValue(value, locale) {
  return translateValue(value, locale, readCache(locale))
}

export function LocalizedTree({ locale, children }) {
  const [cache, setCache] = useState(() => ({ locale, translations: readCache(locale) }))
  const [isTranslating, setIsTranslating] = useState(false)
  const [translationProgress, setTranslationProgress] = useState(1)
  const [translationEstimateMs, setTranslationEstimateMs] = useState(3000)
  const [translationError, setTranslationError] = useState('')
  const localeRef = useRef(locale)
  const mountedRef = useRef(false)
  localeRef.current = locale
  const phrases = useMemo(() => {
    const collected = new Set()
    collectPhrases(children, collected)
    collected.add('Language')
    return Array.from(collected)
  }, [children])
  const phraseSignature = JSON.stringify(phrases)
  const translations = cache.locale === locale ? cache.translations : {}

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    const savedTranslations = readCache(locale)
    setCache({ locale, translations: savedTranslations })
    setTranslationError('')

    if (locale === 'en') {
      setIsTranslating(false)
      setTranslationProgress(1)
      return
    }

    const targetLanguage = modelLanguageCodes[locale]
    if (!targetLanguage) {
      setIsTranslating(false)
      setTranslationProgress(1)
      setTranslationError(`No IndicTrans2 language code is configured for "${locale}".`)
      return
    }

    const pending = getPendingTranslations(locale)
    const missing = phrases.filter(phrase => !savedTranslations[phrase] && !pending.has(phrase))
    if (!missing.length) {
      setIsTranslating(pending.size > 0)
      if (!pending.size) setTranslationProgress(1)
      return
    }

    missing.forEach(phrase => pending.add(phrase))
    setTranslationProgress(1)
    setTranslationEstimateMs(Math.max(3000, Math.ceil(pending.size / requestBatchLimit) * 2500))
    setIsTranslating(true)
    const translateMissing = async () => {
      try {
        let updatedTranslations = savedTranslations
        for (let start = 0; start < missing.length; start += requestBatchLimit) {
          const batch = missing.slice(start, start + requestBatchLimit)
          const response = await fetch('/api/translation/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target_language: targetLanguage, texts: batch })
          })
          if (!response.ok) {
            const error = await response.json().catch(() => ({}))
            throw new Error(error.error || `Local translation returned HTTP ${response.status}.`)
          }

          const result = await response.json()
          if (
            result.target_language !== targetLanguage ||
            !Array.isArray(result.translations) ||
            result.translations.length !== batch.length ||
            result.translations.some(translation => typeof translation !== 'string' || !translation.trim())
          ) {
            throw new Error('The local translation API returned an invalid response.')
          }

          const translated = Object.fromEntries(
            batch.map((phrase, index) => [phrase, result.translations[index].trim()])
          )
          updatedTranslations = { ...readCache(locale), ...updatedTranslations, ...translated }
          writeCache(locale, updatedTranslations)
          if (mountedRef.current && localeRef.current === locale) {
            setCache({ locale, translations: updatedTranslations })
          }
        }
      } catch (error) {
        if (mountedRef.current && localeRef.current === locale) {
          setTranslationError(`Local translation is unavailable: ${error.message}`)
        }
      } finally {
        missing.forEach(phrase => pending.delete(phrase))
        if (mountedRef.current && localeRef.current === locale) {
          setIsTranslating(pending.size > 0)
          if (!pending.size) setTranslationProgress(1)
        }
      }
    }

    translateMissing()
  }, [locale, phraseSignature])

  useEffect(() => {
    if (!isTranslating) return undefined

    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt
      setTranslationProgress(Math.max(0, 1 - elapsed / translationEstimateMs))
    }, 80)

    return () => window.clearInterval(timer)
  }, [isTranslating, translationEstimateMs])

  return <>
    {localizeNode(children, locale, translations)}
    {(isTranslating || translationError) && <div
      className={`locale-service-status${translationError ? ' error' : ''}`}
      role={translationError ? 'alert' : 'status'}
    >
      {translationError || <>
        <span>Translating</span>
        <span
          className="locale-service-spinner"
          style={{ '--translation-progress': translationProgress }}
          aria-hidden="true"
        />
      </>}
    </div>}
  </>
}

export function LocalePicker({ locale, onChange, className = '' }) {
  return <label className={`locale-picker ${className}`}>
    <span className="locale-picker-label">{localizeValue('Language', locale)}</span>
    <select aria-label={localizeValue('Language', locale)} value={locale} onChange={event => onChange(event.target.value)}>
      {languages.map(([code, name]) => <option data-preserve-text key={code} value={code}>{name}</option>)}
    </select>
  </label>
}
