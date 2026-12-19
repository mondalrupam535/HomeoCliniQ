import { useEffect, useState } from 'react'
import logo from '../HomeoCliniQ-logo.png'
import { LocalePicker, LocalizedTree } from './localization.jsx'
import { supabase } from './supabase.js'
import { parseCaseSummary } from './caseSummary.js'
import './doctor-dashboard.css'

const initialQuestionSet = []

const appointmentTypes = {
  video_consultation: 'Video consultation',
  clinic_visit: 'Clinic visit',
  phone_consultation: 'Phone consultation',
}

const navigationItems = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'patients', label: 'Patients', icon: 'patients' },
  { id: 'messages', label: 'Messages', icon: 'messages' },
  { id: 'appointments', label: 'Appointments', icon: 'calendar' },
  { id: 'questions', label: 'Question set', icon: 'questions' },
]

const viewDescriptions = {
  overview: 'A clear view of your patients, completed cases, and upcoming appointments.',
  patients: 'Patients who selected you as their doctor appear here.',
  messages: 'Review completed patient cases and send a follow-up message.',
  appointments: 'Schedule and manage appointments with your connected patients.',
  questions: 'Manage the general questions used in patient interviews.',
}

async function loadDoctorWorkspace(doctorId) {
  if (!supabase) {
    throw new Error('The patient workspace is unavailable because Supabase is not configured.')
  }

  const [patientsResult, appointmentsResult, notificationsResult] = await Promise.all([
    supabase
      .from('patient_profiles')
      .select('user_id, full_name, age, gender')
      .eq('connected_doctor_id', doctorId)
      .order('full_name'),
    supabase
      .from('appointments')
      .select('id, patient_id, scheduled_at, duration_minutes, visit_type, notes, status')
      .eq('doctor_id', doctorId)
      .in('status', ['scheduled', 'completed'])
      .order('scheduled_at'),
    supabase
      .from('doctor_notifications')
      .select('id, notification_type, patient_user_id, conversation_id, title, body, created_at, read_at')
      .eq('recipient_user_id', doctorId)
      .in('notification_type', ['new_case', 'patient_connected'])
      .order('created_at', { ascending: false })
      .limit(30),
  ])

  if (patientsResult.error) throw patientsResult.error
  if (appointmentsResult.error) throw appointmentsResult.error
  if (notificationsResult.error) throw notificationsResult.error

  const patients = patientsResult.data || []
  const patientsById = new Map(patients.map((patient) => [patient.user_id, patient]))
  const patientIds = patients.map((patient) => patient.user_id)
  let cases = []

  if (patientIds.length > 0) {
    const casesResult = await supabase
      .from('conversations')
      .select('id, user_id, summary, completed_at, created_at')
      .in('user_id', patientIds)
      .eq('status', 'completed')
      .not('summary', 'is', null)
      .order('completed_at', { ascending: false })

    if (casesResult.error) throw casesResult.error
    cases = (casesResult.data || []).map((item) => ({
      ...item,
      patient: patientsById.get(item.user_id),
    }))
  }

  return {
    patients,
    cases,
    appointments: appointmentsResult.data || [],
    notifications: notificationsResult.data || [],
  }
}

function formatDateTime(value, locale) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'

  return new Intl.DateTimeFormat(locale || 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function localDateValue() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function patientName(patient) {
  return patient?.full_name?.trim() || 'Patient'
}

function Icon({ name }) {
  const paths = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    patients: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    account: <><circle cx="12" cy="8" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    messages: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    questions: <><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" /><path d="M12 17h.01" /><circle cx="12" cy="12" r="9" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  }

  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

export default function DoctorDashboard({ locale = 'en', onLocaleChange }) {
  const [activeView, setActiveView] = useState('overview')
  const [authUser, setAuthUser] = useState(null)
  const [doctorProfile, setDoctorProfile] = useState(null)
  const [patients, setPatients] = useState([])
  const [cases, setCases] = useState([])
  const [appointments, setAppointments] = useState([])
  const [notifications, setNotifications] = useState([])
  const [selectedConversationId, setSelectedConversationId] = useState('')
  const [caseMessages, setCaseMessages] = useState([])
  const [messageDraft, setMessageDraft] = useState('')
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [schedulePatientId, setSchedulePatientId] = useState('')
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleTime, setScheduleTime] = useState('')
  const [scheduleDuration, setScheduleDuration] = useState('30')
  const [scheduleType, setScheduleType] = useState('video_consultation')
  const [scheduleNotes, setScheduleNotes] = useState('')
  const [questionSet, setQuestionSet] = useState(initialQuestionSet)
  const [isSavingQuestions, setIsSavingQuestions] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSavingAppointment, setIsSavingAppointment] = useState(false)
  const [isSendingMessage, setIsSendingMessage] = useState(false)
  const [dashboardError, setDashboardError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [dismissingNotificationIds, setDismissingNotificationIds] = useState([])
  const [dismissedAppointmentIds, setDismissedAppointmentIds] = useState([])

  const selectedCase = cases.find((item) => item.id === selectedConversationId) || null
  const unreadCaseCount = notifications.filter((item) => !item.read_at).length
  const appointmentReminders = appointments.filter((item) => {
    const scheduledAt = new Date(item.scheduled_at)
    const millisecondsUntilAppointment = scheduledAt.getTime() - now.getTime()
    return !dismissedAppointmentIds.includes(item.id)
      && millisecondsUntilAppointment >= 0
      && millisecondsUntilAppointment <= 60 * 60 * 1000
  })
  const notificationCount = appointmentReminders.length + unreadCaseCount

  const appointmentIsCompleted = (appointment) => {
    const start = new Date(appointment.scheduled_at)
    const end = new Date(start.getTime() + Number(appointment.duration_minutes || 30) * 60 * 1000)
    return appointment.status === 'completed' || now.getTime() >= end.getTime()
  }

  const deleteAppointment = async (appointmentId) => {
    if (!supabase) return
    const { error } = await supabase
      .from('appointments')
      .delete()
      .eq('id', appointmentId)
      .eq('doctor_id', authUser.id)
    if (error) {
      setDashboardError(error.message || 'Could not delete the appointment.')
      return
    }
    setAppointments((current) => current.filter((item) => item.id !== appointmentId))
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60 * 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!authUser || !supabase) return

    const elapsedAppointments = appointments.filter((appointment) => (
      appointment.status === 'scheduled'
      && now.getTime() >= (
        new Date(appointment.scheduled_at).getTime()
        + Number(appointment.duration_minutes || 30) * 60 * 1000
      )
    ))
    if (elapsedAppointments.length === 0) return

    Promise.all(elapsedAppointments.map((appointment) => (
      supabase
        .from('appointments')
        .update({ status: 'completed', updated_at: now.toISOString() })
        .eq('id', appointment.id)
        .eq('doctor_id', authUser.id)
        .eq('status', 'scheduled')
    ))).then((results) => {
      const failed = results.find((result) => result.error)
      if (failed) {
        setDashboardError(failed.error.message || 'Could not update completed appointments.')
        return
      }
      const completedIds = new Set(elapsedAppointments.map((appointment) => appointment.id))
      setAppointments((current) => current.map((appointment) => (
        completedIds.has(appointment.id) ? { ...appointment, status: 'completed' } : appointment
      )))
    })
  }, [appointments, authUser, now])

  const createCasePdf = async (caseItem) => {
    const { createCaseSummaryPdf } = await import('./caseSummaryPdf.js')
    return createCaseSummaryPdf(caseItem.summary, { createdAt: caseItem.completed_at || caseItem.created_at })
  }

  const viewCasePdf = async () => {
    if (!selectedCase) return
    try {
      const pdfBlob = await createCasePdf(selectedCase)
      const pdfUrl = URL.createObjectURL(pdfBlob)
      const pdfWindow = window.open(pdfUrl, '_blank', 'noopener,noreferrer')
      if (!pdfWindow) setDashboardError('Your browser blocked the PDF preview. Allow pop-ups for this page and try again.')
      window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000)
    } catch (error) {
      setDashboardError(`Could not create the case PDF: ${error.message}`)
    }
  }

  const downloadCasePdf = async () => {
    if (!selectedCase) return
    try {
      const pdfBlob = await createCasePdf(selectedCase)
      const pdfUrl = URL.createObjectURL(pdfBlob)
      const link = document.createElement('a')
      link.href = pdfUrl
      link.download = `HomeoCliniQ-Case-Summary-${selectedCase.id.slice(0, 8)}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000)
    } catch (error) {
      setDashboardError(`Could not download the case PDF: ${error.message}`)
    }
  }

  const refreshPracticeData = async (doctorId, isCurrent = () => true) => {
    const workspace = await loadDoctorWorkspace(doctorId)
    if (!isCurrent()) return

    setPatients(workspace.patients)
    setCases(workspace.cases)
    setAppointments(workspace.appointments)
    setNotifications(workspace.notifications)
    setSelectedConversationId((current) => (
      workspace.cases.some((item) => item.id === current)
        ? current
        : workspace.cases[0]?.id || ''
    ))
  }

  useEffect(() => {
    document.body.classList.add('doctor-dashboard-body')
    return () => document.body.classList.remove('doctor-dashboard-body')
  }, [])

  useEffect(() => {
    let active = true
    let channel

    const initialize = async () => {
      try {
        if (!supabase) {
          throw new Error('The doctor workspace is unavailable because Supabase is not configured.')
        }

        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError) throw authError
        if (!user) {
          window.location.href = '/login?role=doctor'
          return
        }
        if (user.user_metadata?.role !== 'doctor') {
          window.location.href = '/dashboard'
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('doctor_profiles')
          .select('user_id, display_name, clinic_name, contact_email')
          .eq('user_id', user.id)
          .maybeSingle()

        if (profileError) throw profileError
        if (!profile) {
          window.location.href = '/onboarding?role=doctor'
          return
        }
        if (!active) return

        setAuthUser(user)
        setDoctorProfile(profile)
        const { data: savedQuestions, error: questionsError } = await supabase
          .from('doctor_questions')
          .select('question')
          .eq('doctor_id', user.id)
          .order('position')
        if (questionsError) throw questionsError
        setQuestionSet((savedQuestions || []).map((item) => item.question))
        await refreshPracticeData(user.id, () => active)
        if (!active) return

        channel = supabase
          .channel(`doctor-dashboard-${user.id}`)
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'doctor_notifications',
            filter: `recipient_user_id=eq.${user.id}`,
          }, () => {
            refreshPracticeData(user.id, () => active).catch((error) => {
              if (active) setDashboardError(error.message || 'Could not refresh doctor notifications.')
            })
          })
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'appointments',
            filter: `doctor_id=eq.${user.id}`,
          }, () => {
            refreshPracticeData(user.id, () => active).catch((error) => {
              if (active) setDashboardError(error.message || 'Could not refresh appointments.')
            })
          })
          .subscribe((status) => {
            if (active && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
              setDashboardError('Live updates are unavailable. Refresh the page to check for new activity.')
            }
          })
      } catch (error) {
        if (active) setDashboardError(error.message || 'Could not load the doctor workspace.')
      } finally {
        if (active) setIsLoading(false)
      }
    }

    initialize()
    return () => {
      active = false
      if (channel && supabase) supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    if (!selectedCase || !supabase) {
      setCaseMessages([])
      return undefined
    }

    let active = true
    let channel

    const loadMessages = async () => {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, user_id, role, content, created_at')
        .eq('conversation_id', selectedCase.id)
        .order('created_at', { ascending: true })

      if (error) throw error
      if (active) setCaseMessages(data || [])
    }

    loadMessages().catch((error) => {
      if (active) setDashboardError(error.message || 'Could not load this case conversation.')
    })

    channel = supabase
      .channel(`doctor-case-${selectedCase.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `conversation_id=eq.${selectedCase.id}`,
      }, () => {
        loadMessages().catch((error) => {
          if (active) setDashboardError(error.message || 'Could not refresh this case conversation.')
        })
      })
      .subscribe()

    return () => {
      active = false
      if (channel) supabase.removeChannel(channel)
    }
  }, [selectedCase?.id])

  useEffect(() => {
    if (!authUser?.id || appointments.length === 0) return undefined

    const nextAppointmentAt = new Date(appointments[0].scheduled_at).getTime()
    const delay = Math.min(
      Math.max(1000, nextAppointmentAt - Date.now() + 1000),
      2147483647,
    )
    const timeout = window.setTimeout(() => {
      refreshPracticeData(authUser.id).catch((error) => {
        setDashboardError(error.message || 'Could not refresh upcoming appointments.')
      })
    }, delay)

    return () => window.clearTimeout(timeout)
  }, [appointments, authUser?.id])

  useEffect(() => {
    if (!notificationOpen) return undefined

    const closeOnOutsideClick = (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('.doctor-notification-anchor')) {
        setNotificationOpen(false)
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [notificationOpen])

  useEffect(() => {
    if (patients.length > 0 && !schedulePatientId) {
      setSchedulePatientId(patients[0].user_id)
    }
  }, [patients, schedulePatientId])

  const markCaseNotificationsRead = async () => {
    const unreadIds = notifications.filter((item) => !item.read_at).map((item) => item.id)
    if (!authUser || unreadIds.length === 0 || !supabase) return

    const readAt = new Date().toISOString()
    const { error } = await supabase
      .from('doctor_notifications')
      .update({ read_at: readAt })
      .eq('recipient_user_id', authUser.id)
      .in('id', unreadIds)
      .is('read_at', null)

    if (error) {
      setDashboardError(error.message || 'Could not mark notifications as read.')
      return
    }

    setNotifications((current) => current.map((item) => (
      unreadIds.includes(item.id) ? { ...item, read_at: readAt } : item
    )))
  }

  const toggleNotifications = () => {
    const opening = !notificationOpen
    setNotificationOpen(opening)
    if (opening) {
      markCaseNotificationsRead().catch((error) => {
        setDashboardError(error.message || 'Could not update notification status.')
      })
    }
  }

  const sendDoctorMessage = async (event) => {
    event.preventDefault()
    const content = messageDraft.trim()
    if (!content || !selectedCase || !authUser || !supabase) return

    setIsSendingMessage(true)
    setDashboardError('')
    setStatusMessage('')

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: selectedCase.id,
          user_id: selectedCase.user_id,
          role: 'doctor',
          content,
        })
        .select('id, user_id, role, content, created_at')
        .single()

      if (error) throw error
      setCaseMessages((current) => [...current, data])
      setMessageDraft('')
      setStatusMessage('Message sent to the patient.')
    } catch (error) {
      setDashboardError(error.message || 'Could not send this message.')
    } finally {
      setIsSendingMessage(false)
    }
  }

  const scheduleAppointment = async (event) => {
    event.preventDefault()
    if (!authUser || !supabase) return

    const scheduledDate = new Date(`${scheduleDate}T${scheduleTime}`)
    if (!Number.isFinite(scheduledDate.getTime()) || scheduledDate <= new Date()) {
      setDashboardError('Choose a valid date and time in the future.')
      return
    }

    setIsSavingAppointment(true)
    setDashboardError('')
    setStatusMessage('')

    try {
      const { data, error } = await supabase
        .from('appointments')
        .insert({
          doctor_id: authUser.id,
          patient_id: schedulePatientId,
          scheduled_at: scheduledDate.toISOString(),
          duration_minutes: Number(scheduleDuration),
          visit_type: scheduleType,
          notes: scheduleNotes.trim() || null,
        })
        .select('id, patient_id, scheduled_at, duration_minutes, visit_type, notes, status')
        .single()

      if (error) throw error

      setAppointments((current) => [...current, data].sort(
        (left, right) => new Date(left.scheduled_at) - new Date(right.scheduled_at),
      ))
      setScheduleOpen(false)
      setScheduleDate('')
      setScheduleTime('')
      setScheduleNotes('')
      setStatusMessage('Appointment scheduled. The patient will see it in their dashboard.')
    } catch (error) {
      setDashboardError(error.message || 'Could not schedule this appointment.')
    } finally {
      setIsSavingAppointment(false)
    }
  }

  const addQuestion = () => setQuestionSet((current) => [...current, ''])

  const updateQuestion = (index, value) => {
    setQuestionSet((current) => current.map((question, itemIndex) => (
      itemIndex === index ? value : question
    )))
  }

  const removeQuestion = (index) => {
    setQuestionSet((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  const saveQuestions = async () => {
    if (!authUser || !supabase) return
    const questions = questionSet.map((question) => question.trim()).filter(Boolean)
    setIsSavingQuestions(true)
    setDashboardError('')
    try {
      const { error: deleteError } = await supabase
        .from('doctor_questions')
        .delete()
        .eq('doctor_id', authUser.id)
      if (deleteError) throw deleteError
      if (questions.length > 0) {
        const { error: insertError } = await supabase
          .from('doctor_questions')
          .insert(questions.map((question, index) => ({
            doctor_id: authUser.id,
            question,
            position: index
          })))
        if (insertError) throw insertError
      }
      setQuestionSet(questions)
      setStatusMessage('General questions saved.')
    } catch (error) {
      setDashboardError(error.message || 'Could not save general questions.')
    } finally {
      setIsSavingQuestions(false)
    }
  }

  const signOut = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setDashboardError('Could not sign out because Supabase is not configured.')
      return
    }

    const { error } = await supabase.auth.signOut()
    if (error) {
      setDashboardError(`Could not sign out: ${error.message}`)
      return
    }
    window.location.href = '/login?role=doctor'
  }

  if (isLoading) {
    return <main className="doctor-auth-required">Loading your doctor workspace…</main>
  }

  if (!authUser || !doctorProfile) {
    return (
      <main className="doctor-auth-required" role="alert">
        <p>{dashboardError || 'Your doctor workspace could not be opened.'}</p>
        <a href="/login?role=doctor">Return to doctor sign in</a>
      </main>
    )
  }

  const currentPage = navigationItems.find((item) => item.id === activeView)
  const openCaseFromNotification = (notification) => {
    if (notification.notification_type === 'patient_connected') {
      setActiveView('patients')
      setNotificationOpen(false)
    } else if (notification.conversation_id) {
      setSelectedConversationId(notification.conversation_id)
      setActiveView('messages')
      setNotificationOpen(false)
    }
  }

  const dismissAppointmentReminder = (appointmentId) => {
    setDismissedAppointmentIds((current) => [...current, appointmentId])
  }

  const dismissNotification = (notification) => {
    if (dismissingNotificationIds.includes(notification.id)) return
    setDismissingNotificationIds((current) => [...current, notification.id])
    window.setTimeout(async () => {
      if (supabase) {
        const { error } = await supabase
          .from('doctor_notifications')
          .delete()
          .eq('id', notification.id)
          .eq('recipient_user_id', authUser.id)
        if (error) setDashboardError(error.message || 'Could not dismiss the notification.')
      }
      setNotifications((current) => current.filter((item) => item.id !== notification.id))
      setDismissingNotificationIds((current) => current.filter((id) => id !== notification.id))
      openCaseFromNotification(notification)
    }, 220)
  }

  return (
    <LocalizedTree locale={locale}>
    <div className="doctor-app">
      <aside className="doctor-sidebar">
        <a href="/" className="doctor-brand" aria-label="HomeoCliniQ home">
          <img src={logo} alt="" />
          <span>HomeoCliniQ</span>
        </a>

        <div className="doctor-sidebar-label">WORKSPACE</div>
        <nav className="doctor-nav" aria-label="Doctor dashboard">
          {navigationItems.map((item) => (
            <button
              key={item.id}
              className={`doctor-nav-item${activeView === item.id ? ' active' : ''}`}
              onClick={() => setActiveView(item.id)}
              type="button"
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === 'messages' && cases.length > 0 && (
                <span className="doctor-nav-count">{cases.length}</span>
              )}
            </button>
          ))}
          <a className="doctor-nav-account" href="/onboarding?role=doctor">
            <Icon name="account" />
            <span>Account</span>
          </a>
        </nav>

        <div className="doctor-sidebar-bottom">
          <p>Care that starts with listening.</p>
          <a href="/login?role=doctor" onClick={signOut}>Sign out</a>
        </div>
      </aside>

      <main className="doctor-main">
        <header className="doctor-topbar">
          <div className="doctor-breadcrumb">
            <span>Workspace</span>
            <span className="doctor-breadcrumb-separator">/</span>
            <strong>{currentPage?.label || 'Overview'}</strong>
          </div>
          <div className="doctor-top-actions">
            <LocalePicker locale={locale} onChange={onLocaleChange} className="doctor-locale-picker" />
            <div className="doctor-notification-anchor">
              <button
                type="button"
                className="doctor-notification"
                onClick={toggleNotifications}
                aria-label={`Notifications${notificationCount ? `, ${notificationCount} items` : ''}`}
                aria-expanded={notificationOpen}
                aria-controls="doctor-notification-popover"
              >
                <Icon name="clock" />
                {notificationCount > 0 && (
                  <span>{notificationCount > 99 ? '99+' : notificationCount}</span>
                )}
              </button>
              {notificationOpen && (
                <section
                  className="doctor-notification-popover"
                  id="doctor-notification-popover"
                  aria-label="Doctor notifications"
                >
                  <div className="doctor-notification-popover-header">
                    <h2>Notifications</h2>
                    <button
                      type="button"
                      className="doctor-notification-close"
                      onClick={() => setNotificationOpen(false)}
                      aria-label="Close notifications"
                    >
                      <Icon name="close" />
                    </button>
                  </div>

                  <h3>New patient activity</h3>
                  {notifications.length > 0 ? (
                    <div className="doctor-notification-list">
                      {notifications.map((item) => (
                        <button
                          key={item.id}
                          className={`doctor-notification-item${item.read_at ? '' : ' unread'}${dismissingNotificationIds.includes(item.id) ? ' dismissing' : ''}`}
                          type="button"
                          onClick={() => dismissNotification(item)}
                        >
                          <strong data-preserve-text>{item.title || (item.notification_type === 'patient_connected' ? 'A patient connected' : 'A patient completed a case')}</strong>
                          <span data-preserve-text>{item.body || 'Open to review the patient activity.'}</span>
                          <small data-preserve-text>{formatDateTime(item.created_at, locale)}</small>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="doctor-notification-empty">No new patient activity.</p>
                  )}

                  <h3>Appointment reminders</h3>
                  {appointmentReminders.length > 0 ? (
                    <div className="doctor-notification-list">
                      {appointmentReminders.slice(0, 5).map((item) => {
                        const patient = patients.find((entry) => entry.user_id === item.patient_id)
                        return (
                          <button
                            className="doctor-notification-item appointment"
                            key={item.id}
                            type="button"
                            onClick={() => dismissAppointmentReminder(item.id)}
                          >
                            <strong data-preserve-text>{patientName(patient)}</strong>
                            <span data-preserve-text>{formatDateTime(item.scheduled_at, locale)} · {appointmentTypes[item.visit_type] || item.visit_type}</span>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="doctor-notification-empty">No appointments in the next hour.</p>
                  )}
                </section>
              )}
            </div>
          </div>
        </header>

        <div className="doctor-page">
          <div className="doctor-page-heading">
            <div>
              <p className="doctor-eyebrow" data-preserve-text>{doctorProfile.clinic_name || 'DOCTOR WORKSPACE'}</p>
              <h1>{currentPage?.label || 'Overview'}</h1>
              <p>{viewDescriptions[activeView]}</p>
            </div>
            {activeView === 'appointments' && (
              <button
                type="button"
                className="doctor-schedule-button"
                onClick={() => setScheduleOpen(true)}
                disabled={patients.length === 0}
                title={patients.length === 0 ? 'A patient must connect to you before scheduling.' : undefined}
              >
                <Icon name="plus" />
                Schedule appointment
              </button>
            )}
          </div>

          {dashboardError && <p className="doctor-feedback error" role="alert" data-preserve-text>{dashboardError}</p>}
          {statusMessage && <p className="doctor-feedback success" role="status" data-preserve-text>{statusMessage}</p>}

          {activeView === 'overview' && (
            <div className="doctor-overview-grid">
              <section className="doctor-overview-cases">
                <div className="doctor-section-heading">
                  <div>
                    <h2>Recent completed cases</h2>
                    <p>{cases.length} {cases.length === 1 ? 'case' : 'cases'} from your connected patients</p>
                  </div>
                  <button type="button" className="doctor-text-button" onClick={() => setActiveView('messages')}>
                    View cases <Icon name="arrow" />
                  </button>
                </div>
                {cases.length > 0 ? (
                  <div className="doctor-overview-list">
                    {cases.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="doctor-overview-case doctor-overview-completed-case"
                        onClick={() => {
                          setSelectedConversationId(item.id)
                          setActiveView('messages')
                        }}
                      >
                        <span className="doctor-patient-avatar">
                          {patientName(item.patient).slice(0, 1).toUpperCase()}
                        </span>
                        <span className="doctor-overview-case-copy">
                          <strong data-preserve-text>{patientName(item.patient)}</strong>
                        </span>
                        <small data-preserve-text>{formatDateTime(item.completed_at || item.created_at, locale)}</small>
                        <Icon name="arrow" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="doctor-empty-panel">
                    <Icon name="messages" />
                    <h3>No completed cases yet</h3>
                    <p>When a connected patient completes an interview, their case will appear here.</p>
                  </div>
                )}
              </section>

              <section className="doctor-overview-cases">
                <div className="doctor-section-heading">
                  <div>
                    <h2>Upcoming appointments</h2>
                    <p>Your next scheduled patient visits</p>
                  </div>
                  <button type="button" className="doctor-text-button" onClick={() => setActiveView('appointments')}>
                    View appointments <Icon name="arrow" />
                  </button>
                </div>
                {appointments.length > 0 ? (
                  <div className="doctor-overview-list">
                    {appointments.slice(0, 4).map((item) => {
                      const patient = patients.find((entry) => entry.user_id === item.patient_id)
                      return (
                        <div className="doctor-overview-case" key={item.id}>
                          <span className="doctor-patient-avatar appointment-avatar"><Icon name="calendar" /></span>
                          <span className="doctor-overview-case-copy">
                            <strong data-preserve-text>{patientName(patient)}</strong>
                            <span>{appointmentTypes[item.visit_type] || item.visit_type}</span>
                          </span>
                          <small data-preserve-text>{formatDateTime(item.scheduled_at, locale)}</small>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="doctor-empty-panel">
                    <Icon name="calendar" />
                    <h3>No upcoming appointments</h3>
                    <p>Appointments you schedule for connected patients will appear here.</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeView === 'patients' && (
            <section className="doctor-directory">
              {patients.length > 0 ? patients.map((patient) => {
                const latestCase = cases.find((item) => item.user_id === patient.user_id)
                const initials = patientName(patient)
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase()

                return (
                  <article className="doctor-directory-card" key={patient.user_id}>
                    <span className="doctor-patient-avatar">{initials}</span>
                    <div className="doctor-directory-copy">
                      <h2 data-preserve-text>{patientName(patient)}</h2>
                      <p data-preserve-text>
                        {[patient.age ? `${patient.age} years` : null, patient.gender]
                          .filter(Boolean)
                          .join(' · ') || 'Patient profile'}
                      </p>
                      <span data-preserve-text>
                        {latestCase
                          ? `Latest case: ${formatDateTime(latestCase.completed_at || latestCase.created_at, locale)}`
                          : 'No completed case yet'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="doctor-text-button"
                      disabled={!latestCase}
                      onClick={() => {
                        if (!latestCase) return
                        setSelectedConversationId(latestCase.id)
                        setActiveView('messages')
                      }}
                    >
                      {latestCase ? 'Open latest case' : 'Waiting for case'} <Icon name="arrow" />
                    </button>
                  </article>
                )
              }) : (
                <div className="doctor-empty-panel">
                  <Icon name="patients" />
                  <h3>No connected patients</h3>
                  <p>Patients who choose you during onboarding will appear in this list.</p>
                </div>
              )}
            </section>
          )}

          {activeView === 'messages' && (
            <div className="doctor-messages-workspace">
              <section className="doctor-case-list">
                <div className="doctor-case-list-heading">
                  <h2>Completed cases</h2>
                  <span>{cases.length}</span>
                </div>
                {cases.length > 0 ? cases.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`doctor-case-list-item${selectedConversationId === item.id ? ' active' : ''}`}
                    onClick={() => setSelectedConversationId(item.id)}
                  >
                    <span className="doctor-patient-avatar"><Icon name="messages" /></span>
                    <strong data-preserve-text>{patientName(item.patient)}</strong>
                    <small data-preserve-text>{formatDateTime(item.completed_at || item.created_at, locale)}</small>
                    <Icon name="arrow" />
                  </button>
                )) : (
                  <div className="doctor-case-list-empty">
                    <p>Completed patient cases will appear here.</p>
                  </div>
                )}
              </section>

              <section className="doctor-case-conversation">
                {selectedCase ? (
                  <>
                    <div className="doctor-case-conversation-heading">
                      <div>
                        <h2 data-preserve-text>{patientName(selectedCase.patient)}</h2>
                        <p>Completed case · <span data-preserve-text>{formatDateTime(selectedCase.completed_at || selectedCase.created_at, locale)}</span></p>
                      </div>
                      <div className="doctor-case-pdf-actions">
                        <button type="button" className="doctor-case-pdf" onClick={() => void viewCasePdf()}>
                          View PDF
                        </button>
                        <button type="button" className="doctor-case-pdf" onClick={() => void downloadCasePdf()}>
                          Download PDF
                        </button>
                      </div>
                    </div>
                    <div className="doctor-case-summary">
                      <h3>Case summary</h3>
                      <div className="doctor-case-summary-sections">
                        {parseCaseSummary(selectedCase.summary).map((section) => (
                          <section className="doctor-case-summary-section" key={`${selectedCase.id}-${section.title}`}>
                            <h4>{section.title}</h4>
                            <p data-preserve-text>{section.content}</p>
                          </section>
                        ))}
                      </div>
                    </div>
                    <h3 className="doctor-patient-chats-heading">Patient chats</h3>
                    <div className="doctor-message-thread" aria-live="polite">
                      {caseMessages.length > 0 ? caseMessages.map((message) => (
                        <article
                          className={`doctor-message${message.role === 'doctor' ? ' from-doctor' : ''}`}
                          key={message.id}
                        >
                          <div>
                            <strong data-preserve-text>
                              {message.role === 'doctor'
                                ? 'You'
                                : message.role === 'patient'
                                  ? patientName(selectedCase.patient)
                                  : 'HomeoCliniQ assistant'}
                            </strong>
                            <small>{formatDateTime(message.created_at, locale)}</small>
                          </div>
                          <p data-preserve-text>{message.content}</p>
                        </article>
                      )) : (
                        <p className="doctor-message-empty">No messages in this case yet.</p>
                      )}
                    </div>
                    <form className="doctor-reply-form" onSubmit={sendDoctorMessage}>
                      <label htmlFor="doctor-reply">Send a message to the patient</label>
                      <div>
                        <textarea
                          id="doctor-reply"
                          value={messageDraft}
                          onChange={(event) => setMessageDraft(event.target.value)}
                          placeholder="Write a follow-up message…"
                          rows={2}
                          required
                        />
                        <button type="submit" disabled={isSendingMessage || !messageDraft.trim()}>
                          <Icon name="send" />
                          {isSendingMessage ? 'Sending…' : 'Send'}
                        </button>
                      </div>
                    </form>
                  </>
                ) : (
                  <div className="doctor-empty-panel">
                    <Icon name="messages" />
                    <h3>Select a completed case</h3>
                    <p>Choose a case from the list to review the interview and message the patient.</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeView === 'appointments' && (
            <section className="doctor-appointments">
              {appointments.length > 0 ? appointments.map((item) => {
                const patient = patients.find((entry) => entry.user_id === item.patient_id)
                const completed = appointmentIsCompleted(item)
                return (
                  <article className="doctor-appointment-card" key={item.id}>
                    <span className="doctor-appointment-icon"><Icon name="calendar" /></span>
                    <div className="doctor-appointment-details">
                      <h2 data-preserve-text>{patientName(patient)}</h2>
                      <p data-preserve-text>{formatDateTime(item.scheduled_at, locale)}</p>
                      <span>
                        {appointmentTypes[item.visit_type] || item.visit_type}
                        {item.duration_minutes ? ` · ${item.duration_minutes} minutes` : ''}
                      </span>
                      {item.notes && <small data-preserve-text>{item.notes}</small>}
                    </div>
                    <div className="doctor-appointment-actions">
                      <span className={`doctor-appointment-status ${completed ? 'completed' : 'upcoming'}`}>
                        {completed ? 'Completed' : 'Upcoming'}
                      </span>
                      {completed && (
                        <button type="button" onClick={() => void deleteAppointment(item.id)}>
                          Delete
                        </button>
                      )}
                    </div>
                  </article>
                )
              }) : (
                <div className="doctor-empty-panel">
                  <Icon name="calendar" />
                  <h3>No upcoming appointments</h3>
                  <p>
                    {patients.length > 0
                      ? 'Schedule an appointment with one of your connected patients to get started.'
                      : 'A patient must connect to you before you can schedule an appointment.'}
                  </p>
                </div>
              )}
            </section>
          )}

          {activeView === 'questions' && (
            <section className="doctor-question-set">
              <div className="doctor-question-set-heading">
                <div>
                  <h2>General interview questions</h2>
                  <p>These questions help gather general context during the patient interview.</p>
                </div>
                <button type="button" className="doctor-add-question" onClick={addQuestion}>
                  <Icon name="plus" /> Add question
                </button>
              </div>
              {questionSet.length > 0 ? questionSet.map((question, index) => (
                <div className="doctor-question-row" key={`question-${index}`}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <input
                    aria-label={`Question ${index + 1}`}
                    value={question}
                    onChange={(event) => updateQuestion(index, event.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeQuestion(index)}
                    aria-label={`Remove question ${index + 1}`}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              )) : (
                <div className="doctor-empty-panel">
                  <Icon name="questions" />
                  <h3>No general questions</h3>
                  <p>Add a question to build your interview set.</p>
                </div>
              )}
              <div className="doctor-question-set-actions">
                <button type="button" className="doctor-save-questions" onClick={() => void saveQuestions()} disabled={isSavingQuestions}>
                  {isSavingQuestions ? 'Saving…' : 'Save questions'}
                </button>
              </div>
            </section>
          )}
        </div>
      </main>

      {scheduleOpen && (
        <div className="doctor-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setScheduleOpen(false)
        }}>
          <section
            className="doctor-schedule-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doctor-schedule-title"
          >
            <div className="doctor-schedule-modal-heading">
              <div>
                <p className="doctor-eyebrow">APPOINTMENTS</p>
                <h2 id="doctor-schedule-title">Schedule an appointment</h2>
              </div>
              <button
                type="button"
                className="doctor-notification-close"
                onClick={() => setScheduleOpen(false)}
                aria-label="Close appointment form"
              >
                <Icon name="close" />
              </button>
            </div>

            <form className="doctor-schedule-form" onSubmit={scheduleAppointment}>
              <label>
                Patient
                <select
                  value={schedulePatientId}
                  onChange={(event) => setSchedulePatientId(event.target.value)}
                  required
                >
                  {patients.map((patient) => (
                    <option value={patient.user_id} key={patient.user_id} data-preserve-text>
                      {patientName(patient)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="doctor-schedule-form-row">
                <label>
                  Date
                  <input
                    type="date"
                    min={localDateValue()}
                    value={scheduleDate}
                    onChange={(event) => setScheduleDate(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Time
                  <input
                    type="time"
                    value={scheduleTime}
                    onChange={(event) => setScheduleTime(event.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="doctor-schedule-form-row">
                <label>
                  Visit type
                  <select value={scheduleType} onChange={(event) => setScheduleType(event.target.value)}>
                    {Object.entries(appointmentTypes).map(([value, label]) => (
                      <option value={value} key={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Duration
                  <select value={scheduleDuration} onChange={(event) => setScheduleDuration(event.target.value)}>
                    <option value="30">30 minutes</option>
                    <option value="45">45 minutes</option>
                    <option value="60">60 minutes</option>
                  </select>
                </label>
              </div>

              <label>
                Notes <span>(optional)</span>
                <textarea
                  value={scheduleNotes}
                  onChange={(event) => setScheduleNotes(event.target.value)}
                  rows={3}
                  placeholder="Add any useful appointment details"
                />
              </label>

              <div className="doctor-schedule-modal-actions">
                <button type="button" className="doctor-cancel-button" onClick={() => setScheduleOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="doctor-schedule-button" disabled={isSavingAppointment}>
                  <Icon name="calendar" />
                  {isSavingAppointment ? 'Scheduling…' : 'Schedule appointment'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
    </LocalizedTree>
  )
}
