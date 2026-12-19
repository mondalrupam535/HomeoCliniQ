import { useEffect, useRef, useState } from 'react'
import logo from '../HomeoCliniQ-logo.png'
import clinicImage from './dashboard-clinic.jpg'
import './dashboard.css'
import { LocalePicker, LocalizedTree, localizeValue } from './localization.jsx'
import { translateToEnglish, translateToIndic } from './chatTranslation.js'
import { speechRecognitionLocales } from './translationLanguages.js'
import { supabase } from './supabase.js'
import {
  getLiveReplyText,
  getQuestionDisplayText,
  getQuestionSuggestions,
  isRawCompletionSummaryMessage
} from './chatPresentation.js'
import { parseCaseSummary } from './caseSummary.js'
import {
  downloadGoogleDriveFile,
  getOrCreateGoogleDriveFolder,
  isGoogleDriveConfigured,
  listGoogleDriveFiles,
  loadGoogleIdentityServices,
  requestGoogleDriveAccessToken,
  uploadGoogleDriveFile
} from './googleDrive.js'

const galleryBucket = 'patient-gallery'
const maxUploadBytes = 50 * 1024 * 1024
const clinicalServiceIdleWindowMs = 12 * 60 * 1000
const clinicalServiceStartupTimeoutMs = 120 * 1000

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateTime(value, locale) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(locale || 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function getAppointmentTypeLabel(type) {
  if (type === 'video_consultation') return 'Video consultation'
  if (type === 'clinic_visit') return 'Clinic visit'
  if (type === 'phone_consultation') return 'Phone consultation'
  return type || 'Appointment'
}

function getGalleryFileType(mimeType = '', fileName = '') {
  const normalizedMimeType = String(mimeType || '').toLowerCase()
  if (normalizedMimeType.startsWith('image/')) return 'image'
  if (normalizedMimeType === 'application/pdf' || /\.pdf$/i.test(fileName)) return 'pdf'
  return 'other'
}

function getGalleryFileTypeLabel(type) {
  if (type === 'image') return 'Image'
  if (type === 'pdf') return 'PDF'
  return 'File'
}

function getConversationState(status) {
  if (status === 'completed') return 'Completed'
  if (status === 'requires_clinician') return 'Needs clinician'
  if (status === 'interrupted') return 'Paused'
  if (status === 'error') return 'Unable to continue'
  return 'In progress'
}

function getConversationStatus(status) {
  if (status === 'completed' || status === 'requires_clinician') return status
  if (status === 'active' || status === 'interrupted' || status === 'error') return status
  return 'error'
}

async function loadGalleryItems(userId) {
  const { data, error } = await supabase
    .from('gallery_items')
    .select('id, file_name, mime_type, size_bytes, storage_path, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error

  const items = await Promise.all((data || []).map(async item => {
    const { data: signedFile, error: signedUrlError } = await supabase
      .storage.from(galleryBucket).createSignedUrl(item.storage_path, 3600)
    if (signedUrlError) throw signedUrlError
    const type = getGalleryFileType(item.mime_type, item.file_name)
    return {
      id: item.id,
      title: item.file_name,
      detail: `Your upload · ${getGalleryFileTypeLabel(type)}`,
      type,
      date: formatDate(item.created_at),
      src: signedFile.signedUrl,
      storagePath: item.storage_path,
      storageProvider: 'supabase'
    }
  }))
  return items
}

function mapGoogleDriveFile(file) {
  const type = getGalleryFileType(file.mimeType, file.name)
  return {
    id: file.id,
    title: file.name,
    detail: `Your Google Drive · ${getGalleryFileTypeLabel(type)}`,
    type,
    date: formatDate(file.createdTime || new Date().toISOString()),
    src: '',
    storageProvider: 'google_drive',
    driveFileId: file.id,
    caseSummaryConversationId: file.appProperties?.homeocliniq_conversation_id || ''
  }
}

const galleryFolders = [
  { id: 'image', label: 'Images', description: 'Photos and scanned images' },
  { id: 'pdf', label: 'PDFs', description: 'Reports, prescriptions, and forms' },
  { id: 'other', label: 'Other files', description: 'Documents and other formats' }
]

function getDriveSessionStorageKey(userId) {
  return `homeocliniq:google-drive:${userId}`
}

function saveDriveSession(userId, session) {
  try {
    window.localStorage.setItem(getDriveSessionStorageKey(userId), JSON.stringify(session))
    return null
  } catch (error) {
    return error
  }
}

function clearDriveSession(userId) {
  if (!userId) return null
  try {
    window.localStorage.removeItem(getDriveSessionStorageKey(userId))
    return null
  } catch (error) {
    return error
  }
}

const icons = {
  home: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></>,
  files: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2M4 5v4h4" /></>,
  folder: <><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><path d="M3 9h18" /></>,
  doctor: <><path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  clip: <><path d="m8 12.5 6.7-6.7a3 3 0 0 1 4.2 4.2l-8.5 8.5a5 5 0 0 1-7.1-7.1l8.5-8.5" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>
}

function Icon({ name, size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>
}

function ClinicalStartupProgress({ percentage }) {
  return <div className="dash-startup-progress" aria-live="polite">
    <div className="dash-startup-progress-head">
      <span>{percentage === 100 ? 'Service ready' : 'Starting clinical service'}</span>
      <strong>{percentage}%</strong>
    </div>
    <div
      className="dash-startup-progress-track"
      role="progressbar"
      aria-label="Estimated clinical service startup progress"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={percentage}
      aria-valuetext={`${percentage}% estimated`}
    ><span style={{ width: `${percentage}%` }} /></div>
    <small>Estimated progress while waiting for the service to respond.</small>
  </div>
}

async function fetchClinicalApi(path, options = {}) {
  if (!supabase) {
    throw new Error('Sign in before starting a clinical interview.')
  }

  const { data: { session }, error } = await supabase.auth.getSession()
  if (error) {
    throw new Error(`Could not verify your sign-in session: ${error.message}`)
  }
  if (!session?.access_token) {
    throw new Error('Your sign-in session has expired. Please sign in again.')
  }

  const headers = new Headers(options.headers)
  headers.set('Authorization', `Bearer ${session.access_token}`)
  return fetch(path, { ...options, headers })
}

async function requestClinicalApi(path, options) {
  let response
  try {
    response = await fetchClinicalApi(path, options)
  } catch (error) {
    if (options?.signal?.aborted) throw error
    if (error instanceof TypeError) {
      throw new Error(`Could not reach the clinical interview service. ${error.message}`)
    }
    throw error
  }

  const body = await response.text()
  let result = null
  if (body) {
    try {
      result = JSON.parse(body)
    } catch (error) {
      if (error instanceof SyntaxError && !response.ok) {
        result = null
      } else {
        throw new Error('The clinical interview service returned invalid JSON.')
      }
    }
  }

  if (!response.ok) {
    const detail = result && typeof result.detail === 'string' ? result.detail : ''
    throw new Error(detail || `The clinical interview service returned HTTP ${response.status}.`)
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('The clinical interview service returned an invalid response.')
  }
  return result
}

function getInterviewReply(result) {
  if (result.status === 'active' && typeof result.question?.text === 'string' && result.question.text.trim()) {
    return {
      text: getQuestionDisplayText(result.question),
      questionId: result.question.question_id,
      suggestions: getQuestionSuggestions(result.question)
    }
  }
  if (result.status === 'requires_clinician' && typeof result.message === 'string' && result.message.trim()) {
    return { text: result.message, suggestions: [] }
  }
  if (result.status === 'completed' && typeof result.summary === 'string' && result.summary.trim()) {
    return { text: `Interview complete. Case summary (not a diagnosis):\n\n${result.summary}`, summary: result.summary, suggestions: [] }
  }
  throw new Error('The clinical interview service returned no next question or completion message.')
}

function getProfileAnswer(questionId, profile) {
  if (!profile) return ''
  if (questionId === 'intake_full_name') return profile.name || ''
  if (questionId === 'intake_age') return profile.age ? `${profile.age} years old` : ''
  if (questionId === 'intake_gender') {
    const genderLabels = {
      woman: 'Woman',
      man: 'Man',
      nonbinary: 'Non-binary',
      'self-describe': 'Prefer not to say',
      'prefer-not-to-say': 'Prefer not to say'
    }
    return genderLabels[profile.gender] || 'Prefer not to say'
  }
  return ''
}

function appendDoctorQuestionsToSummary(summary, questions, answers) {
  const baseSummary = typeof summary === 'string' ? summary.trim() : ''
  const doctorSection = [
    'Additional questions from the doctor:',
    ...questions.map((question, index) => `Q: ${question}\nA: ${answers[index] || ''}`)
  ].join('\n')
  return [baseSummary, doctorSection].filter(Boolean).join('\n\n')
}

async function localizeAssistantMessage(message, locale, signal) {
  const originalText = message.originalText ?? message.text
  const originalSuggestions = message.originalSuggestions ?? message.suggestions ?? []
  if (locale === 'en') {
    return {
      message: { ...message, originalText, originalSuggestions, text: originalText, suggestions: originalSuggestions },
      error: ''
    }
  }

  const translate = async value => {
    try {
      return { text: await translateToIndic(value, locale, signal), error: '' }
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError') throw error
      return { text: value, error: error.message }
    }
  }
  const translatedText = await translate(originalText)
  const translatedSuggestions = []
  for (const suggestion of originalSuggestions) {
    translatedSuggestions.push(await translate(suggestion))
  }
  return {
    message: {
      ...message,
      originalText,
      originalSuggestions,
      text: translatedText.text,
      suggestions: translatedSuggestions.map(item => item.text)
    },
    error: [translatedText.error, ...translatedSuggestions.map(item => item.error)].find(Boolean) || ''
  }
}

async function localizeAssistantMessages(messages, locale, signal) {
  const localizedMessages = []
  const errors = []
  const concurrency = 4
  for (let start = 0; start < messages.length; start += concurrency) {
    const batch = messages.slice(start, start + concurrency)
    const localizedBatch = await Promise.all(
      batch.map(message => localizeAssistantMessage(message, locale, signal))
    )
    localizedBatch.forEach(({ message, error }) => {
      localizedMessages.push(message)
      if (error) errors.push(error)
    })
  }
  return { messages: localizedMessages, errors }
}

async function localizeHistoryMessages(messages, locale, signal) {
  const assistantMessages = messages
    .filter(message => message.role === 'assistant')
    .map(message => ({ id: message.id, from: 'assistant', text: message.content }))
  const localized = await localizeAssistantMessages(assistantMessages, locale, signal)
  const localizedById = new Map(localized.messages.map(message => [message.id, message]))
  return {
    messages: messages.map(message => ({
      ...message,
      displayContent: message.role === 'assistant'
        ? localizedById.get(message.id)?.text || message.content
        : message.content
    })),
    errors: localized.errors
  }
}

export default function PatientDashboard({ locale = 'en', onLocaleChange, previewMode = false }) {
  const [activeView, setActiveView] = useState('chat')
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [sessionStatus, setSessionStatus] = useState('idle')
  const [isLoading, setIsLoading] = useState(false)
  const [authUser, setAuthUser] = useState(null)
  const [isAuthLoading, setIsAuthLoading] = useState(!previewMode)
  const [patientProfile, setPatientProfile] = useState(previewMode
    ? { name: 'Demo Patient', age: '', gender: 'prefer-not-to-say' }
    : null)
  const [selectedGalleryFolder, setSelectedGalleryFolder] = useState('')
  const [uploads, setUploads] = useState([])
  const [notice, setNotice] = useState('')
  const [notificationAnchor, setNotificationAnchor] = useState('')
  const [doctorNotifications, setDoctorNotifications] = useState([])
  const [upcomingAppointments, setUpcomingAppointments] = useState([])
  const [notificationLoading, setNotificationLoading] = useState(false)
  const [notificationError, setNotificationError] = useState('')
  const [availableDoctors, setAvailableDoctors] = useState([])
  const [isDeletingDoctorMessages, setIsDeletingDoctorMessages] = useState(false)
  const notificationReadTimerRef = useRef(null)
  const [connectedDoctor, setConnectedDoctor] = useState(null)
  const [doctorSearch, setDoctorSearch] = useState('')
  const [selectedDoctorId, setSelectedDoctorId] = useState('')
  const [isSavingDoctor, setIsSavingDoctor] = useState(false)
  const [doctorQuestions, setDoctorQuestions] = useState([])
  const [doctorQuestionIndex, setDoctorQuestionIndex] = useState(0)
  const [doctorQuestionAnswers, setDoctorQuestionAnswers] = useState([])
  const [doctorQuestionActive, setDoctorQuestionActive] = useState(false)
  const [doctorQuestionOriginalSummary, setDoctorQuestionOriginalSummary] = useState('')
  const [selectedUpload, setSelectedUpload] = useState(null)
  const [chatHistory, setChatHistory] = useState([])
  const [activeHistory, setActiveHistory] = useState(null)
  const [historyMessages, setHistoryMessages] = useState([])
  const [isHistoryLoading, setIsHistoryLoading] = useState(false)
  const [summaryPdfSavingIds, setSummaryPdfSavingIds] = useState([])
  const [conversationToDelete, setConversationToDelete] = useState(null)
  const [conversationDeleteError, setConversationDeleteError] = useState('')
  const [isDeletingConversation, setIsDeletingConversation] = useState(false)
  const [driveAuth, setDriveAuth] = useState(null)
  const [driveFolderId, setDriveFolderId] = useState('')
  const [isGoogleIdentityReady, setIsGoogleIdentityReady] = useState(false)
  const [isDriveConnecting, setIsDriveConnecting] = useState(false)
  const [startupProgress, setStartupProgress] = useState(null)
  const messageEndRef = useRef(null)
  const messagesRef = useRef(messages)
  const historyMessagesRef = useRef(historyMessages)
  const localeRef = useRef(locale)
  const sessionIdRef = useRef('')
  const conversationIdRef = useRef('')
  const authUserRef = useRef(null)
  const requestInFlightRef = useRef(false)
  const requestControllerRef = useRef(null)
  const clinicalServiceReadyAtRef = useRef(0)
  const summaryPdfSavingIdsRef = useRef(new Set())
  const mountedRef = useRef(false)
  const fileInputRef = useRef(null)
  const drivePreviewObjectUrlRef = useRef('')
  messagesRef.current = messages
  historyMessagesRef.current = historyMessages
  localeRef.current = locale

  const prepareAssistantMessage = async (message, signal) => {
    let targetLocale
    let localized
    do {
      targetLocale = localeRef.current
      localized = await localizeAssistantMessage(message, targetLocale, signal)
    } while (targetLocale !== localeRef.current)
    return localized
  }

  const prepareHistoryMessages = async messagesToLocalize => {
    let targetLocale
    let localized
    do {
      targetLocale = localeRef.current
      localized = await localizeHistoryMessages(messagesToLocalize, targetLocale)
    } while (targetLocale !== localeRef.current)
    return localized
  }

  useEffect(() => {
    document.body.classList.add('dashboard-body')
    document.title = `${localizeValue('Patient dashboard', locale)} | HomeoCliniQ`
    return () => {
      document.body.classList.remove('dashboard-body')
    }
  }, [locale])

  useEffect(() => {
    if (previewMode || !isGoogleDriveConfigured) return
    let active = true
    void loadGoogleIdentityServices()
      .then(() => {
        if (active) setIsGoogleIdentityReady(true)
      })
      .catch(error => {
        if (active) setNotice(`Google Drive is unavailable: ${error.message}`)
      })
    return () => {
      active = false
    }
  }, [previewMode])

  useEffect(() => {
    if (!driveAuth) return
    const timeout = window.setTimeout(() => {
      setDriveAuth(null)
      setDriveFolderId('')
      const storageError = clearDriveSession(authUser?.id)
      setNotice(storageError
        ? `Google Drive access expired, but its saved session could not be cleared: ${storageError.message}`
        : 'Google Drive access expired. Reconnect your account to view or upload files.')
    }, Math.max(0, driveAuth.expiresAt - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [driveAuth, authUser?.id])

  useEffect(() => {
    if (previewMode || !isGoogleDriveConfigured || !authUser?.id) return

    const userId = authUser.id
    const storageKey = getDriveSessionStorageKey(userId)
    let storedSession
    try {
      storedSession = window.localStorage.getItem(storageKey)
      if (!storedSession) {
        storedSession = window.sessionStorage.getItem(storageKey)
        if (storedSession) {
          window.localStorage.setItem(storageKey, storedSession)
          window.sessionStorage.removeItem(storageKey)
        }
      }
      if (!storedSession) return
    } catch (error) {
      setNotice(`Could not read the saved Google Drive session: ${error.message}`)
      return
    }

    let savedSession
    try {
      savedSession = JSON.parse(storedSession)
    } catch (error) {
      const storageError = clearDriveSession(userId)
      setNotice(storageError
        ? `The saved Google Drive session is invalid: ${error.message} It could not be cleared: ${storageError.message}`
        : 'The saved Google Drive session is invalid. Reconnect your account to continue.')
      return
    }

    const isValidSession = typeof savedSession?.accessToken === 'string'
      && savedSession.accessToken.length > 0
      && typeof savedSession.folderId === 'string'
      && savedSession.folderId.length > 0
      && Number.isFinite(savedSession.expiresAt)
      && savedSession.expiresAt > Date.now()
    if (!isValidSession) {
      const storageError = clearDriveSession(userId)
      const reason = Number.isFinite(savedSession?.expiresAt) && savedSession.expiresAt <= Date.now()
        ? 'Google Drive access expired. Reconnect your account to view or upload files.'
        : 'The saved Google Drive session is invalid. Reconnect your account to continue.'
      setNotice(storageError ? `${reason} The expired session could not be cleared: ${storageError.message}` : reason)
      return
    }

    let active = true
    setDriveAuth({ accessToken: savedSession.accessToken, expiresAt: savedSession.expiresAt })
    setDriveFolderId(savedSession.folderId)
    void listGoogleDriveFiles(savedSession.accessToken, savedSession.folderId, userId)
      .then(driveFiles => {
        if (!active) return
        setUploads(current => [
          ...driveFiles.map(mapGoogleDriveFile),
          ...current.filter(item => item.storageProvider !== 'google_drive')
        ])
        setNotice('Google Drive connection restored.')
      })
      .catch(error => {
        if (!active) return
        setDriveAuth(null)
        setDriveFolderId('')
        const storageError = clearDriveSession(userId)
        setNotice(storageError
          ? `Could not restore Google Drive: ${error.message} The saved session could not be cleared: ${storageError.message}`
          : `Could not restore Google Drive: ${error.message} Reconnect your account to continue.`)
      })

    return () => {
      active = false
    }
  }, [authUser?.id, previewMode])

  useEffect(() => () => {
    if (drivePreviewObjectUrlRef.current) URL.revokeObjectURL(drivePreviewObjectUrlRef.current)
  }, [])

  useEffect(() => {
    if (!notificationAnchor) return
    const handlePointerDown = event => {
      if (!(event.target instanceof Element) || !event.target.closest('.dash-notification-anchor')) {
        setNotificationAnchor('')
      }
    }
    const handleKeyDown = event => {
      if (event.key === 'Escape') setNotificationAnchor('')
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [notificationAnchor])

  useEffect(() => {
    if (previewMode) {
      setIsAuthLoading(false)
      return
    }

    let active = true
    const loadAccountData = async () => {
      if (!supabase) {
        setNotice('Supabase is not configured. Add the project URL and anon/publishable key to .env.local.')
        setIsAuthLoading(false)
        return
      }

      try {
        const { data: { user }, error } = await supabase.auth.getUser()
        if (error) throw error
        if (!user) {
          window.location.href = '/login?role=patient'
          return
        }
        if (!active) return

        setAuthUser(user)
        authUserRef.current = user
        const [profileResult, conversationsResult, doctorsResult] = await Promise.all([
          supabase.from('patient_profiles').select('full_name, age, gender, avatar_path, connected_doctor_id').eq('user_id', user.id).maybeSingle(),
          supabase.from('conversations').select('id, title, status, summary, created_at, updated_at, completed_at')
            .eq('user_id', user.id).order('updated_at', { ascending: false }),
          supabase.from('doctor_profiles')
            .select('user_id, display_name, clinic_name')
            .eq('is_active', true)
            .order('display_name')
        ])
        if (!active) return

        if (doctorsResult.error) {
          setNotice(`Could not load available doctors: ${doctorsResult.error.message}`)
        } else {
          setAvailableDoctors(doctorsResult.data || [])
        }

        if (profileResult.error) {
          setNotice(`Could not load your patient profile: ${profileResult.error.message}`)
        } else if (!profileResult.data) {
          window.location.href = '/onboarding?role=patient'
          return
        } else {
          let avatarUrl = ''
          if (profileResult.data.avatar_path) {
            const { data: avatar, error: avatarError } = await supabase
              .storage.from(galleryBucket).createSignedUrl(profileResult.data.avatar_path, 3600)
            if (avatarError) {
              setNotice(`Could not load your profile photo: ${avatarError.message}`)
            } else {
              avatarUrl = avatar.signedUrl
            }
          }
          if (!active) return
          setPatientProfile({
            name: profileResult.data.full_name,
            age: String(profileResult.data.age),
            gender: profileResult.data.gender,
            avatarPath: profileResult.data.avatar_path,
            avatarUrl,
            connectedDoctorId: profileResult.data.connected_doctor_id
          })
          if (profileResult.data.connected_doctor_id) {
            const connectedId = profileResult.data.connected_doctor_id
            const { data: doctor, error: doctorError } = await supabase
              .from('doctor_profiles')
              .select('user_id, display_name, clinic_name')
              .eq('user_id', connectedId)
              .maybeSingle()
            if (active) {
              if (doctorError) {
                setNotice(`Could not load your connected doctor: ${doctorError.message}`)
              } else if (doctor) {
                setConnectedDoctor(doctor)
                setDoctorSearch(`${doctor.display_name} · ${doctor.clinic_name}`)
                setSelectedDoctorId(doctor.user_id)
                const { data: questions, error: questionsError } = await supabase
                  .from('doctor_questions')
                  .select('question')
                  .eq('doctor_id', doctor.user_id)
                  .order('position')
                if (active) {
                  if (questionsError) {
                    setNotice(`Could not load your doctor's questions: ${questionsError.message}`)
                  } else {
                    setDoctorQuestions((questions || []).map((item) => item.question).filter(Boolean))
                  }
                }
              }
            }
          }
        }
        if (conversationsResult.error) {
          setNotice(`Could not load chat history: ${conversationsResult.error.message}`)
        } else {
          setChatHistory(conversationsResult.data || [])
        }
        try {
          setUploads(await loadGalleryItems(user.id))
        } catch (galleryError) {
          if (active) setNotice(`Could not load your health gallery: ${galleryError.message}`)
        }
        if (active) setIsAuthLoading(false)
      } catch (error) {
        if (active) {
          setNotice(`Could not load your account data: ${error.message}`)
          setIsAuthLoading(false)
        }
      }
    }

    void loadAccountData()
    const { data: { subscription } } = supabase?.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') window.location.href = '/login?role=patient'
    }) || { data: { subscription: null } }
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [previewMode])

  useEffect(() => {
    if (previewMode || !authUser?.id || !supabase) {
      setDoctorNotifications([])
      setUpcomingAppointments([])
      setNotificationLoading(false)
      return undefined
    }

    let active = true
    let channel

    const refreshNotifications = async () => {
      setNotificationLoading(true)
      try {
        const [notificationsResult, appointmentsResult] = await Promise.all([
          supabase
            .from('doctor_notifications')
            .select('id, notification_type, title, body, created_at, read_at')
            .eq('recipient_user_id', authUser.id)
            .eq('notification_type', 'doctor_message')
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('appointments')
            .select('id, scheduled_at, duration_minutes, visit_type, notes')
            .eq('patient_id', authUser.id)
            .eq('status', 'scheduled')
            .gte('scheduled_at', new Date().toISOString())
            .order('scheduled_at')
            .limit(20),
        ])

        if (notificationsResult.error) throw notificationsResult.error
        if (appointmentsResult.error) throw appointmentsResult.error
        if (!active) return

        setDoctorNotifications(notificationsResult.data || [])
        setUpcomingAppointments(appointmentsResult.data || [])
        setNotificationError('')
      } catch (error) {
        if (active) setNotificationError(error.message || 'Could not load doctor messages and appointments.')
      } finally {
        if (active) setNotificationLoading(false)
      }
    }

    void refreshNotifications()
    channel = supabase
      .channel(`patient-notifications-${authUser.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'doctor_notifications',
        filter: `recipient_user_id=eq.${authUser.id}`,
      }, () => {
        refreshNotifications()
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'appointments',
        filter: `patient_id=eq.${authUser.id}`,
      }, () => {
        refreshNotifications()
      })
      .subscribe(status => {
        if (active && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
          setNotificationError('Live updates are unavailable. Refresh the page to check for new activity.')
        }
      })

    return () => {
      active = false
      if (channel) supabase.removeChannel(channel)
    }
  }, [authUser?.id, previewMode])

  useEffect(() => {
    if (previewMode || !authUser?.id || !supabase || upcomingAppointments.length === 0) {
      return undefined
    }

    let active = true
    const nextAppointmentAt = new Date(upcomingAppointments[0].scheduled_at).getTime()
    const delay = Math.min(
      Math.max(1000, nextAppointmentAt - Date.now() + 1000),
      2147483647
    )
    const timeout = window.setTimeout(async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('id, scheduled_at, duration_minutes, visit_type, notes')
        .eq('patient_id', authUser.id)
        .eq('status', 'scheduled')
        .gte('scheduled_at', new Date().toISOString())
        .order('scheduled_at')
        .limit(20)

      if (!active) return
      if (error) {
        setNotificationError(error.message || 'Could not refresh upcoming appointments.')
        return
      }
      setUpcomingAppointments(data || [])
    }, delay)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [authUser?.id, previewMode, upcomingAppointments])

  useEffect(() => () => {
    if (notificationReadTimerRef.current) window.clearTimeout(notificationReadTimerRef.current)
  }, [])

  const markDoctorNotificationsRead = async () => {
    if (previewMode || !authUser?.id || !supabase) return
    const readAt = new Date().toISOString()
    const { error } = await supabase
      .from('doctor_notifications')
      .update({ read_at: readAt })
      .eq('recipient_user_id', authUser.id)
      .eq('notification_type', 'doctor_message')
      .is('read_at', null)

    if (error) {
      setNotificationError(error.message || 'Could not mark doctor messages as read.')
      return
    }
    setDoctorNotifications(current => current.map(item => (
      item.read_at ? item : { ...item, read_at: readAt }
    )))
  }

  const toggleNotifications = () => {
    setNotificationAnchor(current => {
      if (current === 'topbar') return ''
      if (!notificationReadTimerRef.current) {
        notificationReadTimerRef.current = window.setTimeout(() => {
          notificationReadTimerRef.current = null
          void markDoctorNotificationsRead()
        }, 5 * 60 * 1000)
      }
      return 'topbar'
    })
  }

  const deleteDoctorMessages = async () => {
    if (previewMode || !authUser?.id || !supabase) return
    setIsDeletingDoctorMessages(true)
    setNotificationError('')
    try {
      const { error } = await supabase
        .from('doctor_notifications')
        .delete()
        .eq('recipient_user_id', authUser.id)
        .eq('notification_type', 'doctor_message')
      if (error) throw error
      setDoctorNotifications([])
    } catch (error) {
      setNotificationError(error.message || 'Could not delete doctor messages.')
    } finally {
      setIsDeletingDoctorMessages(false)
    }
  }

  const saveMessage = async (conversationId, role, content) => {
    if (previewMode) throw new Error('Chat is unavailable in read-only preview mode.')
    const { error } = await supabase.from('chat_messages').insert({
      conversation_id: conversationId,
      user_id: authUser.id,
      role,
      content
    })
    if (error) throw new Error(`Could not save this chat message: ${error.message}`)
  }

  const updateConversation = async (status, { title, summary } = {}) => {
    if (previewMode) throw new Error('Chat is unavailable in read-only preview mode.')
    if (!conversationIdRef.current) throw new Error('No saved conversation is active.')
    const updates = {
      status: getConversationStatus(status),
      updated_at: new Date().toISOString()
    }
    if (title) updates.title = title
    if (typeof summary === 'string') updates.summary = summary
    if (status === 'completed') updates.completed_at = new Date().toISOString()
    const { error } = await supabase.from('conversations').update(updates)
      .eq('id', conversationIdRef.current).eq('user_id', authUser.id)
    if (error) throw new Error(`Could not update the saved conversation: ${error.message}`)
  }

  const refreshChatHistory = async () => {
    if (previewMode || !authUser) return []
    const { data, error } = await supabase
      .from('conversations')
      .select('id, title, status, summary, created_at, updated_at, completed_at')
      .eq('user_id', authUser.id)
      .order('updated_at', { ascending: false })
    if (error) throw new Error(`Could not refresh chat history: ${error.message}`)
    setChatHistory(data || [])
    return data || []
  }

  const openHistoryItem = async item => {
    if (previewMode) return
    setActiveHistory(item)
    setHistoryMessages([])
    setIsHistoryLoading(true)
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, role, content, created_at')
        .eq('conversation_id', item.id)
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: true })
      if (error) throw error
      const localized = await prepareHistoryMessages(data || [])
      setHistoryMessages(localized.messages)
      if (localized.errors.length) {
        setNotice(`Some saved assistant messages could not be translated. The original text is shown. ${localized.errors[0]}`)
      }
    } catch (error) {
      setNotice(`Could not load this conversation: ${error.message}`)
    } finally {
      setIsHistoryLoading(false)
    }
  }

  const deleteConversation = async () => {
    if (!conversationToDelete || !authUser) {
      setConversationDeleteError('Your account is not available. Refresh the page and try again.')
      return
    }
    if (
      conversationToDelete.id === conversationIdRef.current
      && (sessionStatus === 'active' || sessionStatus === 'connecting' || requestInFlightRef.current)
    ) {
      setConversationDeleteError('Finish or close the active interview before deleting its saved conversation.')
      return
    }

    setIsDeletingConversation(true)
    setConversationDeleteError('')
    try {
      const { data, error } = await supabase
        .from('conversations')
        .delete()
        .eq('id', conversationToDelete.id)
        .eq('user_id', authUser.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('This conversation could not be found in your account.')

      setChatHistory(current => current.filter(item => item.id !== conversationToDelete.id))
      if (activeHistory?.id === conversationToDelete.id) {
        setActiveHistory(null)
        setHistoryMessages([])
      }
      setConversationToDelete(null)
      setNotice('Conversation deleted.')
    } catch (error) {
      setConversationDeleteError(`Could not delete this conversation: ${error.message}`)
    } finally {
      setIsDeletingConversation(false)
    }
  }

  const waitForClinicalService = async signal => {
    if (Date.now() - clinicalServiceReadyAtRef.current < clinicalServiceIdleWindowMs) return

    const startedAt = Date.now()
    const deadline = startedAt + clinicalServiceStartupTimeoutMs
    const updateProgress = () => {
      const elapsed = Date.now() - startedAt
      setStartupProgress(Math.min(95, Math.floor((elapsed / clinicalServiceStartupTimeoutMs) * 95)))
    }
    setStartupProgress(0)
    const progressTimer = window.setInterval(updateProgress, 1000)

    try {
      while (Date.now() < deadline) {
        if (signal.aborted) throw signal.reason || new DOMException('The request was aborted.', 'AbortError')

        const remaining = deadline - Date.now()
        const probeController = new AbortController()
        const abortProbe = () => probeController.abort()
        signal.addEventListener('abort', abortProbe, { once: true })
        const probeTimeout = window.setTimeout(abortProbe, Math.min(65000, remaining))
        let response
        try {
          response = await fetchClinicalApi('/api/v1/health', {
            method: 'GET',
            signal: probeController.signal
          })
        } catch (error) {
          if (signal.aborted) throw error
          if (!probeController.signal.aborted && !(error instanceof TypeError)) throw error
        } finally {
          window.clearTimeout(probeTimeout)
          signal.removeEventListener('abort', abortProbe)
        }

        if (response?.ok) {
          await response.body?.cancel()
          clinicalServiceReadyAtRef.current = Date.now()
          setStartupProgress(100)
          return
        }

        if (response && ![502, 503, 504].includes(response.status)) {
          const body = await response.text()
          let detail = ''
          if (body) {
            try {
              const result = JSON.parse(body)
              if (result && typeof result.detail === 'string') detail = result.detail
            } catch (error) {
              if (!(error instanceof SyntaxError)) throw error
            }
          }
          throw new Error(detail || `Clinical service startup check failed (HTTP ${response.status}).`)
        }

        if (response?.status === 503) {
          const body = await response.clone().text()
          if (/not configured|could not verify your sign-in/i.test(body)) {
            throw new Error('The clinical service is unavailable. Please try again later.')
          }
        }
        await response?.body?.cancel()

        if (Date.now() < deadline) {
          await new Promise(resolve => window.setTimeout(resolve, Math.min(3000, deadline - Date.now())))
        }
      }

      throw new Error('The clinical service is taking longer than expected to start. Please try again shortly.')
    } finally {
      window.clearInterval(progressTimer)
    }
  }

  const startInterview = async ({ deletePrevious = false } = {}) => {
    if (previewMode) {
      setNotice('Starting chats is unavailable in read-only preview mode.')
      return
    }
    if (requestInFlightRef.current) return
    if (!patientProfile) {
      setNotice('Your patient profile is not available. Complete or reload profile setup before starting a chat.')
      return
    }
    if (!patientProfile.connectedDoctorId) {
      setActiveView('doctor')
      setNotice('Connect to a doctor before starting a conversation.')
      return
    }
    const previousSessionStatus = sessionStatus
    requestInFlightRef.current = true
    const controller = new AbortController()
    requestControllerRef.current = controller
    setIsLoading(true)
    setNotice('')
    let cleanupWarning = ''
    let serviceReady = false

    try {
      await waitForClinicalService(controller.signal)
      serviceReady = true
      setMessages([])
      setSessionStatus('connecting')

      if (deletePrevious && sessionIdRef.current) {
        const previousSessionId = sessionIdRef.current
        if (conversationIdRef.current && sessionStatus === 'active') {
          try {
            await updateConversation('interrupted')
          } catch (error) {
            setNotice(error.message)
            return
          }
        }
        sessionIdRef.current = ''
        setSessionId('')
        try {
          const response = await fetchClinicalApi(`/api/v1/sessions/${encodeURIComponent(previousSessionId)}`, {
            method: 'DELETE'
          })
          if (!response.ok && response.status !== 404) {
            throw new Error(`HTTP ${response.status}`)
          }
        } catch (error) {
          cleanupWarning = `The previous interview could not be closed: ${error.message}`
          console.warn('Could not close the previous clinical interview.', error)
        }
      }
      if (deletePrevious) conversationIdRef.current = ''

      let result = await requestClinicalApi('/api/v1/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeopathic_mode: true }),
        signal: controller.signal
      })
      clinicalServiceReadyAtRef.current = Date.now()
      if (typeof result.session_id !== 'string' || !result.session_id) {
        throw new Error('The clinical interview service did not return an interview session ID.')
      }
      if (controller.signal.aborted || !mountedRef.current) {
        void fetchClinicalApi(`/api/v1/sessions/${encodeURIComponent(result.session_id)}`, { method: 'DELETE' })
          .catch(error => console.warn('Could not close the unused clinical interview session.', error))
        return
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      const sessionUserId = sessionData?.session?.user?.id
      if (sessionError || !sessionUserId) {
        void fetchClinicalApi(`/api/v1/sessions/${encodeURIComponent(result.session_id)}`, { method: 'DELETE' })
          .catch(error => console.warn('Could not close the unsaved clinical interview session.', error))
        throw new Error(sessionError?.message || 'Your sign-in session expired. Please sign in again.')
      }
      const { data: conversation, error: conversationError } = await supabase.from('conversations')
        .insert({
          user_id: sessionUserId,
          clinical_session_id: result.session_id,
          title: 'New consultation',
          status: getConversationStatus(result.status)
        })
        .select('id')
        .single()
      if (conversationError) {
        void fetchClinicalApi(`/api/v1/sessions/${encodeURIComponent(result.session_id)}`, { method: 'DELETE' })
          .catch(error => console.warn('Could not close the unsaved clinical interview session.', error))
        throw new Error(`Could not save this conversation: ${conversationError.message}`)
      }
      conversationIdRef.current = conversation.id
      sessionIdRef.current = result.session_id
      setSessionId(result.session_id)

      let reply = getInterviewReply(result)
      const autoAnsweredQuestions = new Set()
      while (result.status === 'active' && reply.questionId) {
        const answer = getProfileAnswer(reply.questionId, patientProfile)
        if (!answer || autoAnsweredQuestions.has(reply.questionId)) break
        autoAnsweredQuestions.add(reply.questionId)
        result = await requestClinicalApi(`/api/v1/sessions/${encodeURIComponent(result.session_id)}/responses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patient_response: answer }),
          signal: controller.signal
        })
        clinicalServiceReadyAtRef.current = Date.now()
        if (controller.signal.aborted || !mountedRef.current) return
        reply = getInterviewReply(result)
      }

      const hasDoctorQuestions = result.status === 'completed' && doctorQuestions.length > 0
      setSessionStatus(hasDoctorQuestions ? 'active' : result.status)
      if (hasDoctorQuestions) {
        setDoctorQuestionActive(true)
        setDoctorQuestionIndex(0)
        setDoctorQuestionAnswers([])
        setDoctorQuestionOriginalSummary(reply.summary || '')
      }
      const originalFirstMessage = hasDoctorQuestions
        ? { id: Date.now(), from: 'assistant', text: `Additional questions from your doctor:\n\n${doctorQuestions[0]}` }
        : { id: Date.now(), from: 'assistant', ...reply, text: getLiveReplyText(reply) }
      const firstMessage = await prepareAssistantMessage(
        originalFirstMessage,
        controller.signal
      )
      setMessages([firstMessage.message])
      await saveMessage(conversation.id, 'assistant', originalFirstMessage.text)
      if (!hasDoctorQuestions) await updateConversation(result.status, { summary: reply.summary })
      void refreshChatHistory().catch(error => {
        console.warn('Could not refresh chat history after starting the interview.', error)
      })
      setNotice([
        cleanupWarning,
        firstMessage.error
          ? `The first assistant message could not be translated. The original text is shown. ${firstMessage.error}`
          : ''
      ].filter(Boolean).join(' '))
      if (reply.summary && !hasDoctorQuestions) {
        void saveSummaryPdfToDrive(conversation.id, reply.summary)
      }
    } catch (error) {
      if (!controller.signal.aborted && mountedRef.current) {
        setSessionStatus(serviceReady ? 'error' : previousSessionStatus)
        setNotice(error.message)
        if (serviceReady && conversationIdRef.current) {
          try {
            await updateConversation('error')
          } catch (saveError) {
            console.error('Could not mark the conversation as interrupted.', saveError)
          }
        }
      }
    } finally {
      requestInFlightRef.current = false
      if (mountedRef.current) {
        setIsLoading(false)
        setStartupProgress(null)
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      requestControllerRef.current?.abort()
      if (conversationIdRef.current && authUserRef.current) {
        void supabase.from('conversations')
          .update({ status: 'interrupted', updated_at: new Date().toISOString() })
          .eq('id', conversationIdRef.current)
          .eq('user_id', authUserRef.current.id)
          .eq('status', 'active')
          .then(({ error }) => {
            if (error) console.warn('Could not mark the clinical interview as interrupted.', error)
          })
      }
      const currentSessionId = sessionIdRef.current
      if (currentSessionId) {
        void fetchClinicalApi(`/api/v1/sessions/${encodeURIComponent(currentSessionId)}`, { method: 'DELETE', keepalive: true })
          .then(response => {
            if (!response.ok && response.status !== 404) {
              console.warn(`Could not close clinical interview session (HTTP ${response.status}).`)
            }
          })
          .catch(error => console.warn('Could not close the clinical interview session.', error))
      }
    }
  }, [])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const updateChatLanguage = async () => {
      const currentAssistantMessages = messagesRef.current.filter(message => message.from === 'assistant')
      const currentHistoryMessages = historyMessagesRef.current
      const [localizedMessages, localizedHistory] = await Promise.all([
        localizeAssistantMessages(currentAssistantMessages, locale, controller.signal),
        localizeHistoryMessages(currentHistoryMessages, locale, controller.signal)
      ])
      if (!active) return

      const localizedById = new Map(localizedMessages.messages.map(message => [message.id, message]))
      setMessages(current => current.map(message => localizedById.get(message.id) || message))
      setHistoryMessages(localizedHistory.messages)
      const firstError = localizedMessages.errors[0] || localizedHistory.errors[0]
      if (firstError) {
        setNotice(`Some assistant messages could not be translated. The original text is shown. ${firstError}`)
      }
    }

    void updateChatLanguage().catch(error => {
      if (active && !controller.signal.aborted) {
        setNotice(`Could not update the chat language: ${error.message}`)
      }
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [locale])

  useEffect(() => {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      }
    }), { threshold: 0.1 })
    document.querySelectorAll('.dash-scroll-reveal').forEach(element => observer.observe(element))
    return () => observer.disconnect()
  }, [activeView, selectedGalleryFolder])

  const addMessage = async () => {
    if (previewMode) {
      setNotice('Sending messages is unavailable in read-only preview mode.')
      return
    }
    const text = draft.trim()
    if (!text || isLoading || requestInFlightRef.current) return
    if (!patientProfile) {
      setNotice('Your patient profile is not available. Complete or reload profile setup before starting a chat.')
      return
    }
    if (doctorQuestionActive) {
      requestInFlightRef.current = true
      setIsLoading(true)
      setDraft('')
      try {
        const englishText = await translateToEnglish(text, localeRef.current)
        await saveMessage(conversationIdRef.current, 'patient', text)
        setMessages(current => [...current, { id: Date.now(), from: 'patient', text }])
        const answers = [...doctorQuestionAnswers, englishText]
        setDoctorQuestionAnswers(answers)
        const nextIndex = doctorQuestionIndex + 1
        if (nextIndex < doctorQuestions.length) {
          setDoctorQuestionIndex(nextIndex)
          const nextText = `Additional questions from your doctor:\n\n${doctorQuestions[nextIndex]}`
          const nextMessage = await prepareAssistantMessage(
            { id: Date.now() + 1, from: 'assistant', text: nextText }
          )
          setMessages(current => [...current, nextMessage.message])
          await saveMessage(conversationIdRef.current, 'assistant', nextText)
          if (nextMessage.error) {
            setNotice(`The next assistant message could not be translated. The original text is shown. ${nextMessage.error}`)
          }
        } else {
          const finalSummary = appendDoctorQuestionsToSummary(doctorQuestionOriginalSummary, doctorQuestions, answers)
          setDoctorQuestionActive(false)
          setSessionStatus('completed')
          await updateConversation('completed', { summary: finalSummary })
          const finalText = 'Additional questions complete. Interview complete.'
          const finalMessage = await prepareAssistantMessage(
            { id: Date.now() + 1, from: 'assistant', text: finalText }
          )
          setMessages(current => [...current, finalMessage.message])
          await saveMessage(conversationIdRef.current, 'assistant', finalText)
          if (finalMessage.error) {
            setNotice(`The completion message could not be translated. The original text is shown. ${finalMessage.error}`)
          }
          void saveSummaryPdfToDrive(conversationIdRef.current, finalSummary)
          void refreshChatHistory().catch(error => console.warn('Could not refresh chat history after doctor questions.', error))
        }
      } catch (error) {
        setDraft(text)
        setNotice(error.message)
      } finally {
        requestInFlightRef.current = false
        setIsLoading(false)
      }
      return
    }
    if (!sessionId || sessionStatus === 'idle' || sessionStatus === 'error') {
      setDraft('')
      await startInterview({ deletePrevious: Boolean(sessionIdRef.current) })
      return
    }
    if (sessionStatus !== 'active') return

    requestInFlightRef.current = true
    const controller = new AbortController()
    requestControllerRef.current = controller
    setIsLoading(true)
    setNotice('')
    let patientMessageSaved = false
    const isFirstPatientAnswer = !messages.some(message => message.from === 'patient')
    try {
      const englishText = await translateToEnglish(text, localeRef.current, controller.signal)
      await waitForClinicalService(controller.signal)
      await saveMessage(conversationIdRef.current, 'patient', text)
      patientMessageSaved = true
      setMessages(current => [...current, { id: Date.now(), from: 'patient', text }])
      setDraft('')
      const result = await requestClinicalApi(`/api/v1/sessions/${encodeURIComponent(sessionId)}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient_response: englishText }),
        signal: controller.signal
      })
      clinicalServiceReadyAtRef.current = Date.now()
      if (controller.signal.aborted || !mountedRef.current) return
      const reply = getInterviewReply(result)
      const hasDoctorQuestions = result.status === 'completed' && doctorQuestions.length > 0
      setSessionStatus(hasDoctorQuestions ? 'active' : result.status)
      const liveReplyText = getLiveReplyText(reply)
      if (hasDoctorQuestions) {
        setDoctorQuestionActive(true)
        setDoctorQuestionIndex(0)
        setDoctorQuestionAnswers([])
        setDoctorQuestionOriginalSummary(reply.summary || '')
        const doctorQuestionText = `Additional questions from your doctor:\n\n${doctorQuestions[0]}`
        const doctorQuestionMessage = await prepareAssistantMessage(
          { id: Date.now() + 1, from: 'assistant', text: doctorQuestionText },
          controller.signal
        )
        setMessages(current => [...current, doctorQuestionMessage.message])
        await saveMessage(conversationIdRef.current, 'assistant', doctorQuestionText)
        if (doctorQuestionMessage.error) {
          setNotice(`The next assistant message could not be translated. The original text is shown. ${doctorQuestionMessage.error}`)
        }
      } else {
        const originalAssistantMessage = {
          id: Date.now() + 1,
          from: 'assistant',
          ...reply,
          text: liveReplyText
        }
        const assistantMessage = await prepareAssistantMessage(
          originalAssistantMessage,
          controller.signal
        )
        setMessages(current => [...current, assistantMessage.message])
        await saveMessage(conversationIdRef.current, 'assistant', liveReplyText)
        await updateConversation(result.status, {
          summary: reply.summary,
          title: isFirstPatientAnswer ? englishText.slice(0, 64) || 'New consultation' : undefined
        })
        if (assistantMessage.error) {
          setNotice(`The assistant reply could not be translated. The original text is shown. ${assistantMessage.error}`)
        }
      }
      void refreshChatHistory().catch(error => {
        console.warn('Could not refresh chat history after the interview response.', error)
      })
      if (reply.summary && !hasDoctorQuestions) {
        void saveSummaryPdfToDrive(conversationIdRef.current, reply.summary)
      }
    } catch (error) {
      if (!controller.signal.aborted && mountedRef.current) {
        const messageSaveFailed = error.message.startsWith('Could not save this chat message:')
        if (!patientMessageSaved) {
          setDraft(text)
          setNotice(`${error.message}${messageSaveFailed ? '' : ' Your answer was not sent to the clinical interview.'}`)
          return
        }
        setSessionStatus('error')
        setNotice(`Could not continue the interview: ${error.message}`)
        try {
          await updateConversation('error', {
            title: isFirstPatientAnswer ? text.slice(0, 64) || 'New consultation' : undefined
          })
        } catch (saveError) {
          setNotice(`Could not continue the interview: ${error.message} ${saveError.message}`)
        }
      }
    } finally {
      requestInFlightRef.current = false
      if (mountedRef.current) {
        setIsLoading(false)
        setStartupProgress(null)
      }
    }
  }

  const getDriveAccessToken = () => {
    if (!driveAuth || driveAuth.expiresAt <= Date.now()) {
      if (driveAuth) {
        setDriveAuth(null)
        setDriveFolderId('')
        const storageError = clearDriveSession(authUser?.id)
        if (storageError) setNotice(`Could not clear the expired Google Drive session: ${storageError.message}`)
      }
      return ''
    }
    return driveAuth.accessToken
  }

  const connectGoogleDrive = async () => {
    if (previewMode) {
      setNotice('Google Drive is unavailable in read-only preview mode.')
      return
    }
    if (!isGoogleDriveConfigured) {
      setNotice('Google Drive is not configured. Add VITE_GOOGLE_CLIENT_ID to .env.local and restart the frontend.')
      return
    }
    if (!isGoogleIdentityReady) {
      setNotice('Google Drive is still loading. Please try again in a moment.')
      return
    }

    setIsDriveConnecting(true)
    setNotice('')
    try {
      const { accessToken, expiresIn } = await requestGoogleDriveAccessToken()
      const expiresAt = Date.now() + expiresIn * 1000
      const folderId = await getOrCreateGoogleDriveFolder(accessToken)
      const driveFiles = await listGoogleDriveFiles(accessToken, folderId, authUser.id)
      const storageError = saveDriveSession(authUser?.id, { accessToken, expiresAt, folderId })
      setDriveAuth({ accessToken, expiresAt })
      setDriveFolderId(folderId)
      setUploads(current => [
        ...driveFiles.map(mapGoogleDriveFile),
        ...current.filter(item => item.storageProvider !== 'google_drive')
      ])
      setNotice(storageError
        ? `Google Drive connected for this session, but this browser could not save the connection for page refresh: ${storageError.message}`
        : 'Google Drive connected. New completed summaries will be saved as PDFs automatically until the access token expires.')
    } catch (error) {
      setDriveAuth(null)
      setDriveFolderId('')
      setNotice(`Could not connect Google Drive: ${error.message}`)
    } finally {
      setIsDriveConnecting(false)
    }
  }

  const disconnectGoogleDrive = () => {
    const storageError = clearDriveSession(authUser?.id)
    if (storageError) {
      setNotice(`Could not clear the saved Google Drive session: ${storageError.message}`)
      return
    }
    setDriveAuth(null)
    setDriveFolderId('')
    setNotice('Google Drive disconnected for this session. Your files remain in your Google Drive.')
  }

  const saveSummaryPdfToDrive = async (conversationId, summary, createdAt = new Date().toISOString()) => {
    if (previewMode) return
    if (!authUser) {
      setNotice('Your case summary is saved in Chat history, but your account is unavailable for Google Drive upload.')
      return
    }

    const accessToken = getDriveAccessToken()
    if (!accessToken) {
      setNotice('Your case summary is saved in Chat history. Connect Google Drive in Health gallery to save it as a PDF.')
      return
    }
    if (summaryPdfSavingIdsRef.current.has(conversationId)) return

    summaryPdfSavingIdsRef.current.add(conversationId)
    setSummaryPdfSavingIds(Array.from(summaryPdfSavingIdsRef.current))
    setNotice('Saving your case summary as a PDF in Google Drive…')
    try {
      const folderId = driveFolderId || await getOrCreateGoogleDriveFolder(accessToken)
      setDriveFolderId(folderId)
      const driveFiles = await listGoogleDriveFiles(accessToken, folderId, authUser.id)
      const existingFile = driveFiles.find(file => (
        file.appProperties?.homeocliniq_conversation_id === conversationId
        && file.appProperties?.homeocliniq_file_type === 'case_summary_pdf'
      ))
      if (existingFile) {
        setUploads(current => [
          mapGoogleDriveFile(existingFile),
          ...current.filter(item => item.driveFileId !== existingFile.id)
        ])
        setNotice('This case summary PDF is already saved in your Google Drive.')
        return
      }

      const { createCaseSummaryPdf } = await import('./caseSummaryPdf.js')
      const pdfBlob = createCaseSummaryPdf(summary, { createdAt })
      const date = Number.isFinite(new Date(createdAt).getTime())
        ? new Date(createdAt).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10)
      const file = new File(
        [pdfBlob],
        `HomeoCliniQ-Case-Summary-${date}-${conversationId.slice(0, 8)}.pdf`,
        { type: 'application/pdf' }
      )
      const uploadedFile = await uploadGoogleDriveFile(
        accessToken,
        folderId,
        file,
        authUser.id,
        {
          homeocliniq_conversation_id: conversationId,
          homeocliniq_file_type: 'case_summary_pdf'
        }
      )
      const savedSummaryFile = {
        ...uploadedFile,
        appProperties: {
          ...uploadedFile.appProperties,
          homeocliniq_conversation_id: conversationId,
          homeocliniq_file_type: 'case_summary_pdf'
        }
      }
      setUploads(current => [
        mapGoogleDriveFile(savedSummaryFile),
        ...current.filter(item => (
          item.driveFileId !== uploadedFile.id
          && item.caseSummaryConversationId !== conversationId
        ))
      ])
      setNotice('Your completed case summary has been saved as a PDF in Google Drive.')
    } catch (error) {
      setNotice(`The summary is saved in Chat history, but its Google Drive PDF could not be saved: ${error.message}`)
    } finally {
      summaryPdfSavingIdsRef.current.delete(conversationId)
      setSummaryPdfSavingIds(Array.from(summaryPdfSavingIdsRef.current))
    }
  }

  const handleUpload = async event => {
    const input = event.currentTarget
    const files = Array.from(input.files || [])
    input.value = ''
    if (!files.length) return
    if (previewMode) {
      setNotice('File uploads are unavailable in read-only preview mode.')
      return
    }
    const invalidFiles = files.filter(file => file.size <= 0 || file.size > maxUploadBytes)
    if (invalidFiles.length) {
      setNotice('Files must be 50 MB or smaller.')
      return
    }
    const accessToken = getDriveAccessToken()
    if (!accessToken) {
      setNotice('Connect Google Drive before adding files. Use the Connect Google Drive button in your gallery.')
      return
    }

    setNotice('')
    const uploadedItems = []
    const failedFiles = []
    let folderId = driveFolderId
    for (const file of files) {
      try {
        if (!folderId) {
          folderId = await getOrCreateGoogleDriveFolder(accessToken)
          setDriveFolderId(folderId)
        }
        const uploadedFile = await uploadGoogleDriveFile(accessToken, folderId, file, authUser.id)
        uploadedItems.push(mapGoogleDriveFile(uploadedFile))
      } catch (error) {
        failedFiles.push(`${file.name}: ${error.message}`)
      }
    }
    if (uploadedItems.length) {
      setUploads(current => [...uploadedItems, ...current])
      setSelectedGalleryFolder('')
    }
    setNotice(failedFiles.length
      ? `Some files could not be fully saved: ${failedFiles.join('; ')}`
      : `${uploadedItems.length} file${uploadedItems.length === 1 ? '' : 's'} saved to your Google Drive gallery.${activeView === 'chat' ? ' The clinical API does not receive file attachments.' : ''}`)
  }

  const openGalleryItem = async item => {
    if (previewMode) {
      setNotice('File previews are unavailable in read-only preview mode.')
      return
    }
    setNotice('')
    if (item.storageProvider === 'google_drive') {
      const accessToken = getDriveAccessToken()
      if (!accessToken) {
        setNotice('Reconnect Google Drive to preview this file.')
        return
      }
      try {
        const fileBlob = await downloadGoogleDriveFile(accessToken, item.driveFileId)
        const previewUrl = URL.createObjectURL(fileBlob)
        if (drivePreviewObjectUrlRef.current) URL.revokeObjectURL(drivePreviewObjectUrlRef.current)
        drivePreviewObjectUrlRef.current = previewUrl
        setSelectedUpload({ ...item, src: previewUrl })
      } catch (error) {
        setNotice(`Could not preview this Google Drive file: ${error.message}`)
      }
      return
    }

    setSelectedUpload(item)
    const { data, error } = await supabase.storage.from(galleryBucket)
      .createSignedUrl(item.storagePath, 3600)
    if (error) {
      setNotice(`Could not create a fresh preview link: ${error.message}`)
      return
    }
    setSelectedUpload(current => current?.id === item.id ? { ...current, src: data.signedUrl } : current)
  }

  const closeGalleryPreview = () => {
    if (drivePreviewObjectUrlRef.current) {
      URL.revokeObjectURL(drivePreviewObjectUrlRef.current)
      drivePreviewObjectUrlRef.current = ''
    }
    setSelectedUpload(null)
  }

  const signOut = async event => {
    event.preventDefault()
    if (previewMode) {
      window.location.href = '/'
      return
    }
    const driveSessionError = clearDriveSession(authUser?.id)
    if (driveSessionError) {
      setNotice(`Could not clear the saved Google Drive session before signing out: ${driveSessionError.message}`)
      return
    }
    const { error } = await supabase.auth.signOut()
    if (error) {
      setNotice(`Could not sign out: ${error.message}`)
      return
    }
    window.location.href = '/login?role=patient'
  }

  const connectDoctor = async () => {
    if (!authUser || !selectedDoctorId) {
      setNotice('Choose a doctor from the matching results before connecting.')
      return
    }
    const doctor = availableDoctors.find(item => item.user_id === selectedDoctorId)
    if (!doctor) {
      setNotice('The selected doctor is not available. Choose another doctor.')
      return
    }

    setIsSavingDoctor(true)
    setNotice('')
    const { error } = await supabase
      .from('patient_profiles')
      .update({ connected_doctor_id: selectedDoctorId, updated_at: new Date().toISOString() })
      .eq('user_id', authUser.id)
    setIsSavingDoctor(false)
    if (error) {
      setNotice(`Could not update your doctor connection: ${error.message}`)
      return
    }
    setConnectedDoctor(doctor)
    setPatientProfile(current => current ? { ...current, connectedDoctorId: selectedDoctorId } : current)
    setDoctorSearch(`${doctor.display_name} · ${doctor.clinic_name}`)
    const { data: questions, error: questionsError } = await supabase
      .from('doctor_questions')
      .select('question')
      .eq('doctor_id', selectedDoctorId)
      .order('position')
    setDoctorQuestions(questionsError ? [] : (questions || []).map((item) => item.question).filter(Boolean))
    setNotice('Your doctor connection was updated.')
  }

  const setLocalizedPrompt = async prompt => {
    try {
      setDraft(await translateToIndic(prompt, localeRef.current))
      setNotice('')
    } catch (error) {
      setNotice(`Could not prepare this prompt in the selected language: ${error.message}`)
    }
  }

  const startVoiceInput = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setNotice('Voice input is not supported in this browser. You can type your message instead.')
      return
    }
    const recognition = new Recognition()
    recognition.lang = speechRecognitionLocales[localeRef.current] || 'en-IN'
    recognition.onresult = event => {
      const transcript = event.results[0][0].transcript
      setDraft(current => `${current}${current ? ' ' : ''}${transcript}`)
      setNotice('')
    }
    recognition.onerror = () => setNotice('Voice input could not start. Please try again or type your message.')
    recognition.start()
  }

  const navItems = [
    { id: 'chat', label: 'Start a chat', icon: 'chat' },
    { id: 'gallery', label: 'Health gallery', icon: 'files', count: uploads.length },
    { id: 'history', label: 'Chat history', icon: 'history' },
    { id: 'doctor', label: 'My doctor', icon: 'doctor' }
  ]

  const visibleUploads = uploads.filter(item => item.type === selectedGalleryFolder)
  const activeGalleryFolder = galleryFolders.find(folder => folder.id === selectedGalleryFolder)
  const patientName = patientProfile?.name || authUser?.user_metadata?.full_name || authUser?.email || 'Patient'
  const patientInitials = patientName.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'P'
  const matchingDoctors = doctorSearch.trim()
    ? availableDoctors.filter(doctor => `${doctor.display_name} ${doctor.clinic_name}`.toLowerCase().includes(doctorSearch.trim().toLowerCase()))
    : []
  const latestConversation = chatHistory[0]
  const visibleHistoryMessages = historyMessages.filter(message => !isRawCompletionSummaryMessage(message))
  const notificationPopover = <div className="dash-notification-popover" id="patient-notifications" role="dialog" aria-labelledby="patient-notifications-title">
    <div className="dash-notification-popover-header">
      <h2 id="patient-notifications-title">Notifications</h2>
      <button className="dash-icon-button" aria-label="Close notifications" onClick={() => setNotificationAnchor('')}><Icon name="close" size={16} /></button>
    </div>
    {notificationError && <p className="dash-notification-error" role="alert" data-preserve-text>{notificationError}</p>}
    {notificationLoading && <p className="dash-notification-empty" role="status">Checking for updates…</p>}
    {!notificationLoading && !notificationError && previewMode && (
      <p className="dash-notification-empty" role="status">No messages or appointments from a doctor yet.</p>
    )}
    {!notificationLoading && !previewMode && upcomingAppointments.length > 0 && (
      <section className="dash-notification-section">
        <h3>Upcoming appointments</h3>
        {upcomingAppointments.map(appointment => (
          <article className="dash-notification-item" key={appointment.id}>
            <strong>{getAppointmentTypeLabel(appointment.visit_type)}</strong>
            <span data-preserve-text>{formatDateTime(appointment.scheduled_at, locale)}</span>
            {appointment.notes && <small data-preserve-text>{appointment.notes}</small>}
          </article>
        ))}
      </section>
    )}
    {!notificationLoading && !previewMode && doctorNotifications.length > 0 && (
      <section className="dash-notification-section">
        <h3>Messages from your doctor</h3>
        {doctorNotifications.map(notification => (
          <article className="dash-notification-item" key={notification.id}>
            <strong data-preserve-text>{notification.title}</strong>
            <span data-preserve-text>{notification.body}</span>
            <small data-preserve-text>{formatDateTime(notification.created_at, locale)}</small>
          </article>
        ))}
      </section>
    )}
    {!notificationLoading && !previewMode && !notificationError
      && upcomingAppointments.length === 0 && doctorNotifications.length === 0 && (
        <p className="dash-notification-empty" role="status">No messages or appointments from a doctor yet.</p>
      )}
  </div>
  const profileCardContent = <>
    <span className="dash-avatar" aria-hidden="true">
      {patientProfile?.avatarUrl ? <img src={patientProfile.avatarUrl} alt="" /> : patientInitials}
    </span>
    <span className="dash-profile-copy">
      <strong data-preserve-text>{patientName}</strong>
      <small>{previewMode ? 'Preview profile' : 'Patient account'}</small>
    </span>
    {!previewMode && <Icon name="arrow" size={15} />}
  </>

  if (isAuthLoading) return <div className="dash-auth-required" role="status">Loading your account…</div>
  if (!authUser && !previewMode) return <div className="dash-auth-required">
    <p role="status">{notice || 'Sign in to access your patient data.'}</p>
    <a href="/login?role=patient">Go to sign in</a>
  </div>

  return <LocalizedTree locale={locale}><div className={`dashboard-app ${activeView === 'chat' ? 'chat-focused' : ''}`}>
    <aside className="dash-sidebar">
      <a className="dash-brand" href="/" aria-label="HomeoCliniQ home" data-preserve-text>
        <span className="dash-logo"><img src={logo} alt="" /></span>
        <span>HomeoClini<span>Q</span></span>
      </a>

      {previewMode
        ? <div className="dash-profile">{profileCardContent}</div>
        : <a className="dash-profile" href="/onboarding?role=patient" aria-label="Edit your patient profile">{profileCardContent}</a>}

      <button className="dash-new-chat" disabled={previewMode || isLoading} onClick={() => { setActiveView('chat'); void startInterview({ deletePrevious: true }) }}>
        <Icon name="plus" /> New conversation
      </button>

      <p className="dash-nav-label">YOUR SPACE</p>
      <nav className="dash-nav" aria-label="Patient dashboard">
        {navItems.map(item => <button key={item.id} className={activeView === item.id ? 'active' : ''} onClick={() => {
          setActiveView(item.id)
          setNotice('')
          if (item.id === 'history') {
            void refreshChatHistory().then(conversations => {
              const firstConversation = conversations[0]
              if (firstConversation) void openHistoryItem(firstConversation)
              else {
                setActiveHistory(null)
                setHistoryMessages([])
              }
            }).catch(error => setNotice(error.message))
          }
        }} aria-current={activeView === item.id ? 'page' : undefined}>
          <Icon name={item.icon} /><span>{item.label}</span>{item.count !== undefined && <small>{item.count}</small>}
        </button>)}
      </nav>

      <div className="dash-side-bottom">
        <a className="dash-logout" href={previewMode ? '/' : '/login?role=patient'} onClick={signOut}>{previewMode ? 'Exit preview' : 'Sign out'} <Icon name="arrow" size={15} /></a>
      </div>
    </aside>

    <main className="dash-main">
      <header className="dash-topbar">
        <div className="dash-breadcrumb"><span>Patient space</span><span>/</span><strong>{navItems.find(item => item.id === activeView)?.label}</strong></div>
        <div className="dash-top-actions">
          <LocalePicker locale={locale} onChange={onLocaleChange} />
          <div className="dash-notification-anchor">
            <button className="dash-icon-button" aria-label="Notifications" aria-haspopup="dialog" aria-expanded={notificationAnchor === 'topbar'} aria-controls={notificationAnchor === 'topbar' ? 'patient-notifications' : undefined} onClick={toggleNotifications}>
              <Icon name="bell" />
              {doctorNotifications.some(item => !item.read_at) && <span className="dash-notification-badge" aria-hidden="true">{doctorNotifications.filter(item => !item.read_at).length}</span>}
            </button>
            {notificationAnchor === 'topbar' && notificationPopover}
          </div>
        </div>
      </header>

      <div className="dash-content">
        {previewMode && <div className="dash-preview-banner" role="status">
          Dashboard preview only. No Supabase account data is loaded, and chats or file changes are not saved.
        </div>}
        {activeView !== 'chat' && <div className="dash-heading-row">
          <div>
            <p className="dash-eyebrow">{activeView === 'chat' ? 'A LITTLE SPACE TO BE HEARD' : 'YOUR HEALTH, IN ONE PLACE'}</p>
            <h1>{activeView === 'chat' ? 'What would you like to share?' : activeView === 'gallery' ? 'Your health gallery' : activeView === 'history' ? 'Past conversations' : 'Your doctor connection'}</h1>
            <p className="dash-subtitle">{activeView === 'chat' ? 'Take your time. You can type, speak, or add files to your gallery.' : activeView === 'gallery' ? 'Prescriptions, reports, and images you’ve added.' : activeView === 'history' ? 'Review saved transcripts and completed case summaries.' : 'Doctor details will appear here when a real connection is available.'}</p>
          </div>
          <span className="dash-demo-badge">
            <span />
            {previewMode ? 'Preview only' : connectedDoctor ? `Connected to ${connectedDoctor.display_name}` : 'Account data'}
          </span>
        </div>}

        {notice && <p className="dash-notice" data-preserve-text role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice"><Icon name="close" size={15} /></button></p>}

        {activeView === 'chat' && <div className="dash-chat-card dash-reveal">
          {messages.length === 0 ? <div className="dash-chat-welcome">
            <div className="dash-dancing-bubble" aria-hidden="true"><span /></div>
            <p className="dash-chat-greeting">Hello, {patientName}</p>
            <h1>How can I assist you today?</h1>
            {isLoading
              ? startupProgress !== null
                ? <ClinicalStartupProgress percentage={startupProgress} />
                : <div className="dash-chat-welcome-note dash-typing-indicator dash-typing-indicator-welcome" role="status" aria-label="HomeoCliniQ assistant is preparing a question"><span /><span /><span /></div>
              : <p className="dash-chat-welcome-note">{previewMode
                ? 'This is a read-only dashboard preview. Sign-in is required to start a clinical interview.'
                : 'Type anything to begin; your first draft is cleared and the interview starts with a question.'}</p>}
            <button className="dash-start-interview" disabled={previewMode || isLoading} onClick={() => void startInterview({ deletePrevious: Boolean(sessionIdRef.current) })}>
              <Icon name="chat" size={17} />
              {previewMode ? 'Read-only preview' : isLoading ? startupProgress !== null ? `Starting ${startupProgress}%` : 'Starting your chat...' : sessionStatus === 'error' ? 'Try again' : 'Start your chat'}
            </button>
          </div> : <div className="dash-chat-body" aria-live="polite">
            <div className="dash-date-divider"><span>Today · New case</span></div>
            {messages.map((message, index) => <div key={message.id} className={`dash-message ${message.from === 'patient' ? 'from-patient' : 'from-assistant'}`}>
              {message.from === 'assistant' && <span className="dash-message-mark" aria-hidden="true"><img src="/photos/chatbot-logo.png" alt="" /></span>}
              <div>
                <p data-preserve-text>{message.text}</p>
                <small>{message.from === 'patient' ? 'You' : <span data-preserve-text>HomeoCliniQ assistant</span>}</small>
                {message.from === 'assistant' && index === messages.length - 1 && sessionStatus === 'active' && message.suggestions?.length > 0 && <div className="dash-suggestion-cards" aria-label="Suggested answers">
                  {message.suggestions.map(suggestion => <button
                    key={suggestion}
                    type="button"
                    data-preserve-text
                    disabled={isLoading || sessionStatus !== 'active'}
                    onClick={() => setDraft(suggestion)}
                  >{suggestion}</button>)}
                </div>}
              </div>
            </div>)}
            {isLoading && <div className="dash-message from-assistant dash-message-typing" role="status" aria-label="Reviewing your answer and preparing the next question or case summary">
              <span className="dash-message-mark" aria-hidden="true"><img src="/photos/chatbot-logo.png" alt="" /></span>
              {startupProgress !== null
                ? <div><ClinicalStartupProgress percentage={startupProgress} /></div>
                : <div className="dash-response-progress">
                  <span className="dash-response-progress-ring" aria-hidden="true" />
                  <span>Reviewing your answer…</span>
                </div>}
            </div>}
            <div ref={messageEndRef} />
          </div>}
          <div className="dash-chat-compose-area">
            <form className="dash-composer" onSubmit={event => { event.preventDefault(); addMessage() }}>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); addMessage() } }} rows="2" placeholder={previewMode ? 'Read-only preview' : sessionStatus === 'active' ? 'Type your answer...' : 'Type anything to start...'} aria-label={sessionStatus === 'active' ? 'Answer the clinical intake question' : 'Type a message to start the chat'} disabled={previewMode || isLoading || ['connecting', 'requires_clinician', 'completed'].includes(sessionStatus)} />
              <div className="dash-composer-bottom">
                <div className="dash-composer-tools">
                  <input ref={fileInputRef} className="dash-file-input" type="file" accept="*/*" multiple onChange={handleUpload} aria-label="Attach health files" disabled={previewMode} />
                  <button type="button" onClick={() => {
                    if (previewMode) {
                      setNotice('File uploads are unavailable in read-only preview mode.')
                      return
                    }
                    if (!getDriveAccessToken()) {
                      setNotice('Connect Google Drive from your health gallery before adding files.')
                      return
                    }
                    fileInputRef.current?.click()
                  }} disabled={previewMode}><Icon name="clip" size={17} /> Add to gallery</button>
                  <button type="button" onClick={startVoiceInput} disabled={previewMode}><Icon name="mic" size={17} /> Speak</button>
                </div>
                <button className="dash-send" type="submit" disabled={previewMode || !draft.trim() || isLoading || ['connecting', 'requires_clinician', 'completed'].includes(sessionStatus)} aria-label="Send to intake assistant"><Icon name="send" size={17} /></button>
              </div>
            </form>
            <div className="dash-prompt-row">
              <span className="dash-saved-prompts-label"><span aria-hidden="true">✦</span> Saved prompts</span>
              <button disabled={isLoading || sessionStatus !== 'active'} onClick={() => void setLocalizedPrompt("I don't know.")}>I’m not sure</button>
              <button disabled={isLoading || sessionStatus !== 'active'} onClick={() => void setLocalizedPrompt('I prefer not to answer.')}>Prefer not to answer</button>
            </div>
            <p className="dash-disclaimer">This tool helps organize what you share. It does not provide diagnoses or urgent medical care.</p>
          </div>
        </div>}

        {activeView === 'gallery' && <div className="dash-gallery-view dash-reveal">
          <div className="dash-section-toolbar"><div><strong>{uploads.length} files</strong><span>{previewMode ? ' · No account files loaded' : ' · Uploaded through your chat or already in your private gallery'}</span></div></div>
          <div className="dash-drive-connection">
            <div>
              <strong>{previewMode ? 'Google Drive unavailable in preview' : driveAuth ? 'Google Drive connected' : 'Save new files to your own Google Drive'}</strong>
              <span>{previewMode
                ? 'Connect a patient account to manage its Google Drive files.'
                : driveAuth
                  ? 'New completed summaries will be saved as PDFs automatically while this Google Drive connection is valid.'
                : isGoogleDriveConfigured
                  ? 'Connect your Google account to view files uploaded through your chat.'
                  : 'Google Drive setup is incomplete. Add VITE_GOOGLE_CLIENT_ID to .env.local and restart the frontend.'}</span>
            </div>
            <button
              className="dash-outline-button"
              type="button"
              disabled={previewMode || isDriveConnecting || (isGoogleDriveConfigured && !isGoogleIdentityReady)}
              onClick={() => driveAuth ? disconnectGoogleDrive() : void connectGoogleDrive()}
            >{previewMode ? 'Unavailable in preview' : isDriveConnecting ? 'Connecting…' : driveAuth ? 'Disconnect' : isGoogleDriveConfigured ? 'Connect Google Drive' : 'Set up Google Drive'}</button>
          </div>
          {selectedGalleryFolder
            ? <>
              <div className="dash-folder-view-header">
                <button className="dash-folder-back" type="button" onClick={() => setSelectedGalleryFolder('')}>← All folders</button>
                <div><h2>{activeGalleryFolder?.label}</h2><p>{activeGalleryFolder?.description}</p></div>
                <span>{visibleUploads.length} {visibleUploads.length === 1 ? 'file' : 'files'}</span>
              </div>
              <div className="dash-gallery-grid">{visibleUploads.map(item => <button className="dash-upload-card dash-scroll-reveal" key={`${item.storageProvider}-${item.id}`} onClick={() => void openGalleryItem(item)}>
                <span className={`dash-upload-preview ${item.type}`}>{item.src && item.type === 'image' ? <img src={item.src} alt="" /> : <span className="dash-paper-preview"><i /><i /><i /><b>{item.type === 'image' ? 'IMG' : item.type === 'pdf' ? 'PDF' : 'FILE'}</b></span>}<span className="dash-file-type">{item.type === 'image' ? 'IMG' : item.type === 'pdf' ? 'PDF' : 'FILE'}</span></span>
                <span className="dash-upload-meta"><strong data-preserve-text>{item.title}</strong><small data-preserve-text>{item.detail}</small><small data-preserve-text>{item.date}</small></span>
              </button>)}</div>
              {!visibleUploads.length && <p className="dash-empty-state">{previewMode
                ? 'Patient files are not loaded in this read-only preview.'
                : `No ${activeGalleryFolder?.label.toLowerCase()} yet. Upload files using the chat paperclip to see them here.`}</p>}
            </>
            : <div className="dash-folder-grid">{galleryFolders.map(folder => {
              const count = uploads.filter(item => item.type === folder.id).length
              return <button className={`dash-folder-card dash-folder-${folder.id} dash-scroll-reveal`} type="button" key={folder.id} onClick={() => setSelectedGalleryFolder(folder.id)}>
                <span className="dash-folder-icon"><Icon name="folder" size={23} /></span>
                <span className="dash-folder-copy"><strong>{folder.label}</strong><small>{folder.description}</small></span>
                <span className="dash-folder-count">{count}</span>
                <Icon name="arrow" size={15} />
              </button>
            })}</div>}
          <div className="dash-gallery-tip"><Icon name="files" size={19} /><p><strong>Keep everything together</strong><span>{previewMode
            ? 'This preview does not load or change patient files.'
            : 'This gallery is view-only. Upload files through the chat paperclip; only your app uploads appear here.'}</span></p><button onClick={() => setActiveView('chat')}>Go to chat <Icon name="arrow" size={15} /></button></div>
        </div>}

        {activeView === 'history' && <div className="dash-history-view dash-reveal">
          <div className="dash-history-panel">
            {chatHistory.map(item => <button key={item.id} className={`dash-history-item ${activeHistory?.id === item.id ? 'selected' : ''}`} onClick={() => void openHistoryItem(item)}>
              <span className="dash-history-icon"><Icon name="chat" /></span><span className="dash-history-copy"><strong data-preserve-text>{item.title}</strong><small data-preserve-text>{formatDate(item.created_at)} · {getConversationState(item.status)}</small></span><Icon name="arrow" size={16} />
            </button>)}
            {!chatHistory.length && <p className="dash-empty-state">{previewMode
              ? 'Conversation history is not loaded in this read-only preview.'
              : 'Your saved conversations will appear here.'}</p>}
          </div>
          <div className="dash-history-detail">
            {activeHistory ? <>
              <span className="dash-detail-icon"><Icon name="history" size={20} /></span><p className="dash-eyebrow">CASE OVERVIEW</p><h2 data-preserve-text>{activeHistory.title}</h2><p className="dash-history-description">Started {formatDate(activeHistory.created_at)}. This conversation is saved to your account.</p>
              {!previewMode && <button className="dash-delete-button" onClick={() => {
                setConversationDeleteError('')
                setConversationToDelete(activeHistory)
              }}>Delete conversation</button>}
              <div className="dash-case-status"><span className={activeHistory.status === 'completed' ? 'complete' : ''}><Icon name={activeHistory.status === 'completed' ? 'check' : 'history'} size={15} /></span><p><strong>{getConversationState(activeHistory.status)}</strong><small>{activeHistory.status === 'completed' ? 'A clinical interview summary is available.' : 'Your saved conversation transcript is shown below.'}</small></p></div>
              {activeHistory.summary && <div className="dash-summary-card">
                <strong>Case summary · Not a diagnosis</strong>
                <div className="dash-summary-sections">
                  {parseCaseSummary(activeHistory.summary).map(section => <section
                    className={`dash-summary-section${/^patient profile|^safety screening/i.test(section.title) ? ' dash-summary-section--compact' : ''}`}
                    key={section.title}
                  >
                    <h3>{section.title}</h3>
                    <p>{section.content}</p>
                  </section>)}
                </div>
                {activeHistory.status === 'completed' && !previewMode && (() => {
                  const savedPdf = uploads.find(item => item.caseSummaryConversationId === activeHistory.id)
                  const isSaving = summaryPdfSavingIds.includes(activeHistory.id)
                  if (savedPdf) return <p className="dash-summary-drive-status" role="status">PDF saved in Google Drive.</p>
                  if (!driveAuth) return <button className="dash-summary-drive-action" onClick={() => setActiveView('gallery')}>Connect Google Drive to save PDF</button>
                  return <button
                    className="dash-summary-drive-action"
                    disabled={isSaving}
                    onClick={() => void saveSummaryPdfToDrive(activeHistory.id, activeHistory.summary, activeHistory.created_at)}
                  >{isSaving ? 'Saving PDF to Google Drive…' : 'Save PDF to Google Drive'}</button>
                })()}
              </div>}
              <h3 className="dash-transcript-heading">Conversation</h3>
              {isHistoryLoading ? <p role="status">Loading conversation…</p> : <div className="dash-history-transcript">
                {visibleHistoryMessages.map(message => <article key={message.id} className={`dash-transcript-message ${message.role === 'patient' ? 'patient' : 'assistant'}`}>
                  <small>{message.role === 'patient' ? 'You' : 'HomeoCliniQ assistant'} · {formatDate(message.created_at)}</small>
                  <p data-preserve-text>{message.displayContent ?? message.content}</p>
                </article>)}
                {!visibleHistoryMessages.length && <p className="dash-empty-state">No saved messages in this conversation.</p>}
              </div>}
            </> : <p className="dash-empty-state">Select a conversation to view its saved transcript and summary.</p>}
          </div>
        </div>}

        {activeView === 'doctor' && <div className="dash-doctor-view dash-reveal">
          {connectedDoctor && (
            <div className="dash-doctor-current">
              <span className="dash-eyebrow">CONNECTED DOCTOR</span>
              <strong data-preserve-text>{connectedDoctor.display_name}</strong>
              <span aria-hidden="true">·</span>
              <span data-preserve-text>{connectedDoctor.clinic_name}</span>
            </div>
          )}
          <section className="dash-doctor-search">
            <input
              type="search"
              value={doctorSearch}
              placeholder={availableDoctors.length ? 'Type a doctor name' : 'No doctors available yet'}
              autoComplete="off"
              disabled={previewMode || !availableDoctors.length}
              onChange={event => {
                setDoctorSearch(event.target.value)
                setSelectedDoctorId('')
              }}
            />
            {doctorSearch.trim() && !selectedDoctorId && (
              <div className="dash-doctor-results" role="listbox" aria-label="Matching doctors">
                {matchingDoctors.length ? matchingDoctors.map(doctor => (
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    key={doctor.user_id}
                    onClick={() => {
                      setSelectedDoctorId(doctor.user_id)
                      setDoctorSearch(`${doctor.display_name} · ${doctor.clinic_name}`)
                    }}
                  >
                    <strong data-preserve-text>{doctor.display_name}</strong>
                    <span data-preserve-text>{doctor.clinic_name}</span>
                  </button>
                )) : <p>No doctors found.</p>}
              </div>
            )}
            {selectedDoctorId && (
              <button
                type="button"
                className="dash-doctor-connect"
                onClick={() => void connectDoctor()}
                disabled={previewMode || isSavingDoctor}
              >
                {isSavingDoctor ? 'Saving…' : connectedDoctor ? 'Update doctor connection' : 'Connect doctor'}
              </button>
            )}
          </section>

          <section className="dash-doctor-messages">
            <div className="dash-section-toolbar">
              <div><strong>Messages from your doctor</strong></div>
              <button type="button" className="dash-text-button" disabled={isDeletingDoctorMessages || doctorNotifications.length === 0} onClick={() => void deleteDoctorMessages()}>
                {isDeletingDoctorMessages ? 'Deleting…' : 'Delete messages'}
              </button>
            </div>
            {doctorNotifications.length > 0 ? doctorNotifications.map(notification => (
              <article className="dash-doctor-message" key={notification.id}>
                <strong data-preserve-text>{notification.title || connectedDoctor?.display_name || 'Your doctor'}</strong>
                <p data-preserve-text>{notification.body}</p>
                <small data-preserve-text>{formatDate(notification.created_at)}</small>
              </article>
            )) : <p className="dash-empty-state">No messages from your doctor yet.</p>}
          </section>
        </div>}
      </div>
    </main>

    {selectedUpload && <div className="dash-modal-backdrop" role="presentation" onClick={closeGalleryPreview}>
      <div className="dash-upload-modal" role="dialog" aria-modal="true" aria-labelledby="dash-modal-title" onClick={event => event.stopPropagation()}>
        <button className="dash-modal-close" onClick={closeGalleryPreview} aria-label="Close preview"><Icon name="close" /></button>
        {selectedUpload.src && selectedUpload.type === 'image'
          ? <img className="dash-modal-image" src={selectedUpload.src} alt="" />
          : selectedUpload.src && selectedUpload.type === 'pdf'
            ? <iframe className="dash-modal-pdf" src={selectedUpload.src} title={`Preview of ${selectedUpload.title}`} data-preserve-text />
            : <div className="dash-modal-document"><Icon name="files" size={34} /><span>{selectedUpload.type === 'other' ? 'File ready' : 'File preview unavailable'}</span>{selectedUpload.src ? <a className="dash-modal-download" href={selectedUpload.src} download={selectedUpload.title}>Download file</a> : <small>Try closing and reopening this item.</small>}</div>}
        <p className="dash-eyebrow">HEALTH GALLERY · <span data-preserve-text>{selectedUpload.date}</span></p><h2 id="dash-modal-title" data-preserve-text>{selectedUpload.title}</h2><p data-preserve-text>{selectedUpload.detail}</p>
        <span className="dash-modal-preview-note">{selectedUpload.storageProvider === 'google_drive' ? 'Stored in your Google Drive. This app does not share gallery files with a doctor.' : 'Stored in your private account. This app does not share gallery files with a doctor.'}</span>
      </div>
    </div>}
    {conversationToDelete && <div className="dash-modal-backdrop" role="presentation" onClick={() => {
      if (!isDeletingConversation) setConversationToDelete(null)
    }}>
      <div className="dash-upload-modal dash-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="dash-delete-conversation-title" onClick={event => event.stopPropagation()}>
        <button className="dash-modal-close" disabled={isDeletingConversation} onClick={() => setConversationToDelete(null)} aria-label="Close confirmation"><Icon name="close" /></button>
        <p className="dash-eyebrow">CHAT HISTORY</p>
        <h2 id="dash-delete-conversation-title">Delete this conversation?</h2>
        <p>This permanently deletes the saved transcript and summary. This action cannot be undone.</p>
        {conversationDeleteError && <p className="dash-delete-error" role="alert">{conversationDeleteError}</p>}
        <div className="dash-delete-dialog-actions">
          <button className="dash-delete-cancel" disabled={isDeletingConversation} onClick={() => setConversationToDelete(null)}>Cancel</button>
          <button className="dash-delete-button" disabled={isDeletingConversation} onClick={() => void deleteConversation()}>
            {isDeletingConversation ? 'Deleting…' : 'Delete conversation'}
          </button>
        </div>
      </div>
    </div>}
  </div></LocalizedTree>
}
