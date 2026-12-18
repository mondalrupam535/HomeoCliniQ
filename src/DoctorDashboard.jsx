import { useEffect, useState } from 'react'
import logo from '../HomeoCliniQ-logo.png'
import doctorImage from './dashboard-doctor.jpg'
import './doctor-dashboard.css'
import { LocalePicker, LocalizedTree, localizeValue } from './localization.jsx'

const patients = [
  {
    id: 'aarav',
    name: 'Aarav Patel',
    initials: 'AP',
    age: 28,
    gender: 'Man',
    height: '174 cm',
    weight: '71 kg',
    concern: 'Recurring headaches for a few days; would like to discuss this at a visit.',
    updated: '12 min ago',
    status: 'Needs review',
    priority: true,
    files: [
      { id: 'a1', title: 'Prescription scan', type: 'PDF', date: 'Today, 9:14 AM', kind: 'document' },
      { id: 'a2', title: 'Patient photo', type: 'JPG', date: 'Today, 9:16 AM', kind: 'image' }
    ]
  },
  {
    id: 'meera',
    name: 'Meera Das',
    initials: 'MD',
    age: 43,
    gender: 'Woman',
    height: '160 cm',
    weight: '62 kg',
    concern: 'Seasonal allergy concerns; shared a previous prescription.',
    updated: '1 hr ago',
    status: 'Summary ready',
    priority: false,
    files: [
      { id: 'm1', title: 'Previous prescription', type: 'PDF', date: 'Yesterday, 6:20 PM', kind: 'document' },
      { id: 'm2', title: 'Lab report', type: 'PDF', date: 'Yesterday, 6:22 PM', kind: 'document' }
    ]
  },
  {
    id: 'kabir',
    name: 'Kabir Roy',
    initials: 'KR',
    age: 36,
    gender: 'Man',
    height: '178 cm',
    weight: '79 kg',
    concern: 'Follow-up request after a recent consultation.',
    updated: 'Yesterday',
    status: 'Appointment needed',
    priority: false,
    files: [{ id: 'k1', title: 'Visit note', type: 'PDF', date: 'Dec 15, 11:05 AM', kind: 'document' }]
  }
]

const initialThreads = {
  aarav: [
    { id: 1, from: 'patient', text: 'I have had a recurring headache for a few days and would like to discuss it during a visit.', time: '9:14 AM' },
    { id: 2, from: 'doctor', text: 'Thanks for sharing this. I’ll review your notes and follow up with next steps.', time: '9:22 AM' }
  ],
  meera: [
    { id: 1, from: 'patient', text: 'I have uploaded my previous prescription and would like to ask about my next appointment.', time: 'Yesterday, 6:20 PM' }
  ],
  kabir: [
    { id: 1, from: 'patient', text: 'Could I arrange a follow-up visit sometime this week?', time: 'Yesterday' }
  ]
}

const initialAppointments = [
  { id: 1, patientId: 'meera', date: 'Today', time: '4:30 PM', kind: 'Video consultation', status: 'Confirmed' },
  { id: 2, patientId: 'kabir', date: 'Tomorrow', time: '11:00 AM', kind: 'Clinic visit', status: 'Confirmed' }
]

const initialQuestionSet = {
  name: 'General questions',
  questions: [
    'When did this concern first begin?',
    'How has it changed since it started?',
    'What makes it feel better or worse?',
    'Is there anything else you would like me to know before your visit?'
  ]
}

const iconShapes = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  patients: <><path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" /></>,
  messages: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></>,
  appointments: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  files: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  note: <><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>
}

function Icon({ name, size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{iconShapes[name]}</svg>
}

export default function DoctorDashboard({ locale = 'en', onLocaleChange }) {
  const [activeView, setActiveView] = useState('overview')
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0].id)
  const [caseTab, setCaseTab] = useState('conversation')
  const [threads, setThreads] = useState(initialThreads)
  const [messageDraft, setMessageDraft] = useState('')
  const [patientSearch, setPatientSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [appointments, setAppointments] = useState(initialAppointments)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleTime, setScheduleTime] = useState('')
  const [scheduleType, setScheduleType] = useState('Video consultation')
  const [scheduleNote, setScheduleNote] = useState('')
  const [reviewedPatients, setReviewedPatients] = useState([])
  const [sharedSummaries, setSharedSummaries] = useState([])
  const [selectedFile, setSelectedFile] = useState(null)
  const [questionSet, setQuestionSet] = useState(initialQuestionSet)
  const [questionModalOpen, setQuestionModalOpen] = useState(false)
  const [questionSetText, setQuestionSetText] = useState('')
  const [questionPickerOpen, setQuestionPickerOpen] = useState(false)

  const patient = patients.find(item => item.id === selectedPatientId) || patients[0]
  const thread = threads[selectedPatientId] || []
  const patientAppointments = appointments.filter(item => item.patientId === selectedPatientId)
  const filteredPatients = patients.filter(item => `${item.name} ${item.concern}`.toLowerCase().includes(patientSearch.toLowerCase()))

  useEffect(() => {
    document.body.classList.add('doctor-dashboard-body')
    document.title = `${localizeValue('Doctor dashboard', locale)} | HomeoCliniQ`
    return () => document.body.classList.remove('doctor-dashboard-body')
  }, [locale])

  const selectPatient = id => {
    setSelectedPatientId(id)
    setCaseTab('conversation')
    setNotice('')
  }

  const sendMessage = event => {
    event.preventDefault()
    const text = messageDraft.trim()
    if (!text) return
    const message = { id: Date.now(), from: 'doctor', text, time: 'Just now' }
    setThreads(current => ({ ...current, [selectedPatientId]: [...(current[selectedPatientId] || []), message] }))
    setMessageDraft('')
    setNotice('Message added to this preview conversation. It has not been sent to a patient.')
  }

  const scheduleAppointment = event => {
    event.preventDefault()
    if (!scheduleDate || !scheduleTime) return
    const scheduledDate = new Date(`${scheduleDate}T00:00:00`)
    const displayDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(scheduledDate)
    const newAppointment = {
      id: Date.now(),
      patientId: selectedPatientId,
      date: displayDate,
      time: scheduleTime,
      kind: scheduleType,
      status: 'Proposed'
    }
    setAppointments(current => [newAppointment, ...current])
    const appointmentMessage = `I’d like to schedule a ${scheduleType.toLowerCase()} on ${displayDate} at ${scheduleTime}.${scheduleNote.trim() ? ` ${scheduleNote.trim()}` : ''}`
    setThreads(current => ({
      ...current,
      [selectedPatientId]: [...(current[selectedPatientId] || []), { id: Date.now() + 1, from: 'doctor', text: appointmentMessage, time: 'Just now' }]
    }))
    setScheduleOpen(false)
    setScheduleDate('')
    setScheduleTime('')
    setScheduleNote('')
    setNotice(`Appointment proposal prepared for ${patient.name}. It has not been sent.`)
    setActiveView('overview')
    setCaseTab('conversation')
  }

  const markReviewed = () => {
    setReviewedPatients(current => current.includes(selectedPatientId) ? current : [...current, selectedPatientId])
    setNotice(`${patient.name}'s case is marked reviewed in this preview.`)
  }

  const shareSummary = () => {
    setSharedSummaries(current => current.includes(selectedPatientId) ? current : [...current, selectedPatientId])
    setThreads(current => ({
      ...current,
      [selectedPatientId]: [...(current[selectedPatientId] || []), { id: Date.now(), from: 'doctor', text: 'I’ve prepared a case summary for you to review.', time: 'Just now' }]
    }))
    setNotice('Summary is marked shared in this preview only.')
  }

  const openQuestionEditor = () => {
    setQuestionSetText(questionSet.questions.join('\n'))
    setQuestionModalOpen(true)
    setNotice('')
  }

  const saveQuestionSet = event => {
    event.preventDefault()
    const questions = questionSetText.split('\n').map(question => question.trim()).filter(Boolean)
    if (!questions.length) {
      setNotice('Add at least one question to keep in your question set.')
      return
    }

    setQuestionSet(current => ({ ...current, questions }))
    setNotice('Your question set was updated in this preview.')
    setQuestionModalOpen(false)
  }

  const sendQuestionSet = () => {
    const timestamp = Date.now()
    const questions = questionSet.questions.map((text, index) => ({
      id: timestamp + index,
      from: 'doctor',
      text,
      time: 'Just now'
    }))
    setThreads(current => ({ ...current, [selectedPatientId]: [...(current[selectedPatientId] || []), ...questions] }))
    setActiveView('messages')
    setCaseTab('conversation')
    setQuestionPickerOpen(false)
    setNotice(`General questions added to ${patient.name}’s preview conversation. They have not been delivered.`)
  }

  const addQuestionToDraft = question => {
    setMessageDraft(current => current ? `${current}${current.endsWith('\n') ? '' : '\n'}${question}` : question)
    setQuestionPickerOpen(false)
  }

  const navItems = [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'patients', label: 'Patients', icon: 'patients', count: patients.length },
    { id: 'messages', label: 'Messages', icon: 'messages' },
    { id: 'appointments', label: 'Appointments', icon: 'appointments', count: appointments.length },
    { id: 'questions', label: 'Question set', icon: 'note' }
  ]

  const caseTabs = [
    { id: 'conversation', label: 'Conversation', icon: 'messages' },
    { id: 'profile', label: 'Patient profile', icon: 'patients' },
    { id: 'files', label: 'Shared files', icon: 'files', count: patient.files.length },
    { id: 'summary', label: 'Case summary', icon: 'note' }
  ]

  return <LocalizedTree locale={locale}><div className={`doctor-app ${activeView === 'messages' ? 'with-aside' : ''}`}>
    <aside className="doctor-sidebar">
      <a className="doctor-brand" href="/" aria-label="HomeoCliniQ home">
        <span className="doctor-logo"><img src={logo} alt="" /></span>
        <span>HomeoClini<span>Q</span></span>
      </a>
      <div className="doctor-profile">
        <img src={doctorImage} alt="" />
        <span><strong>Dr. Arjun Mehta</strong><small>Doctor account · Demo</small></span>
      </div>
      <button className="doctor-new-case" onClick={() => { setActiveView('patients'); setNotice('Choose a sample patient to review their case.') }}>
        <Icon name="plus" /> Patient cases
      </button>
      <p className="doctor-nav-label">WORKSPACE</p>
      <nav className="doctor-nav" aria-label="Doctor dashboard">
        {navItems.map(item => <button key={item.id} className={activeView === item.id ? 'active' : ''} onClick={() => { setActiveView(item.id); setNotice('') }} aria-current={activeView === item.id ? 'page' : undefined}>
          <Icon name={item.icon} /><span>{item.label}</span>{item.count && <small>{item.count}</small>}
        </button>)}
      </nav>
      <div className="doctor-sidebar-bottom">
        <div className="doctor-preview-note"><span>✦</span><p>Demo workspace<small>Patient data is sample-only</small></p></div>
        <a href="/login?role=doctor">Sign out <Icon name="arrow" size={15} /></a>
      </div>
    </aside>

    <main className="doctor-main">
      <header className="doctor-topbar">
        <div className="doctor-breadcrumb"><span>Doctor space</span><span>/</span><strong>{navItems.find(item => item.id === activeView)?.label}</strong></div>
        <div className="doctor-top-actions">
          <label className="doctor-search"><Icon name="search" /><input value={patientSearch} onChange={event => setPatientSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') setActiveView('patients') }} placeholder="Find a patient" aria-label="Find a patient" /></label>
          <LocalePicker locale={locale} onChange={onLocaleChange} />
          <button className="doctor-notification" onClick={() => setNotice('You’re all caught up in this preview.')} aria-label="Notifications"><span>2</span><Icon name="clock" /></button>
          <span className="doctor-initials">AM</span>
        </div>
      </header>

      <div className="doctor-content">
        <div className="doctor-heading-row">
          <div>
            <p className="doctor-eyebrow">{activeView === 'overview' ? 'YOUR CLINIC, AT A GLANCE' : activeView === 'patients' ? 'PATIENT DIRECTORY' : activeView === 'messages' ? 'PATIENT COMMUNICATION' : activeView === 'appointments' ? 'YOUR SCHEDULE' : 'REUSABLE PATIENT QUESTIONS'}</p>
            <h1>{activeView === 'overview' ? 'Good afternoon, Dr. Mehta' : activeView === 'patients' ? 'Patient cases' : activeView === 'messages' ? 'Messages' : activeView === 'appointments' ? 'Appointments' : 'Question set'}</h1>
            <p>{activeView === 'overview' ? 'Review incoming cases and follow up with your patients.' : activeView === 'patients' ? 'Open a patient profile to review the details they shared.' : activeView === 'messages' ? 'Continue a conversation or prepare an appointment message.' : activeView === 'appointments' ? 'Review upcoming visits and propose a time to a patient.' : 'Keep one reusable list of questions for any patient. Changes are kept in this preview only.'}</p>
          </div>
          <span className="doctor-preview-badge"><i /> Demo data</span>
        </div>

        {notice && <p className="doctor-notice" data-preserve-text role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice"><Icon name="close" size={15} /></button></p>}

        {activeView === 'overview' && <div className="doctor-stats">
          <article><span className="doctor-stat-icon green"><Icon name="patients" /></span><div><small>Active patients</small><strong>03</strong><em>Sample profiles</em></div></article>
          <article><span className="doctor-stat-icon amber"><Icon name="clock" /></span><div><small>Cases to review</small><strong>{patients.filter(item => item.priority && !reviewedPatients.includes(item.id)).length.toString().padStart(2, '0')}</strong><em>Needs your attention</em></div></article>
          <article><span className="doctor-stat-icon blue"><Icon name="calendar" /></span><div><small>Upcoming visits</small><strong>{appointments.length.toString().padStart(2, '0')}</strong><em>Sample schedule</em></div></article>
        </div>}

        {activeView === 'overview' && <section className="doctor-overview-cases">
          <div className="doctor-overview-heading"><div><h2>Recent patient cases</h2><p>Open a case when you’re ready to follow up.</p></div><button onClick={() => setActiveView('patients')}>View all <Icon name="arrow" size={14} /></button></div>
          <div className="doctor-overview-list">{patients.map(item => <article className="doctor-overview-row" key={item.id}>
            <span className={`doctor-patient-avatar avatar-${item.id}`} data-preserve-text>{item.initials}</span>
            <div><strong data-preserve-text>{item.name}</strong><p data-preserve-text>{item.concern}</p></div>
            <span className={`doctor-status-pill ${reviewedPatients.includes(item.id) ? 'reviewed' : ''}`}>{reviewedPatients.includes(item.id) ? 'Reviewed' : item.status}</span>
            <button onClick={() => { selectPatient(item.id); setActiveView('messages') }}>Open case <Icon name="arrow" size={14} /></button>
          </article>)}</div>
        </section>}

        {activeView === 'messages' && <div className="doctor-workspace">
          <section className="doctor-patient-list">
            <div className="doctor-list-heading"><div><h2>{activeView === 'messages' ? 'Recent conversations' : 'Patient queue'}</h2><p>{filteredPatients.length} sample patients</p></div><button aria-label="Search patients" onClick={() => setActiveView('patients')}><Icon name="search" size={17} /></button></div>
            <div className="doctor-queue">{filteredPatients.map(item => <button key={item.id} className={`doctor-queue-item ${selectedPatientId === item.id ? 'selected' : ''}`} onClick={() => selectPatient(item.id)}>
              <span className={`doctor-patient-avatar avatar-${item.id}`} data-preserve-text>{item.initials}</span>
              <span className="doctor-queue-copy"><strong data-preserve-text>{item.name}</strong><small data-preserve-text>{item.concern}</small><em data-preserve-text>{reviewedPatients.includes(item.id) ? 'Reviewed' : item.status} · {item.updated}</em></span>
              {item.priority && !reviewedPatients.includes(item.id) && <i className="doctor-priority-dot" />}
            </button>)}
              {!filteredPatients.length && <p className="doctor-empty">No sample patients match your search.</p>}
            </div>
            <button className="doctor-view-all" onClick={() => setActiveView('patients')}>View all patients <Icon name="arrow" size={15} /></button>
          </section>

          <section className="doctor-case-panel">
            <div className="doctor-case-heading">
              <div><p className="doctor-eyebrow">SAMPLE PATIENT CASE</p><h2 data-preserve-text>{patient.name}</h2><span data-preserve-text>{reviewedPatients.includes(patient.id) ? 'Reviewed' : patient.status} · Updated {patient.updated}</span></div>
              <button className="doctor-schedule-button" onClick={() => setScheduleOpen(true)}><Icon name="calendar" size={16} /> Schedule</button>
            </div>
            <div className="doctor-tabs" role="tablist" aria-label="Patient case details">
              {caseTabs.map(tab => <button key={tab.id} role="tab" aria-selected={caseTab === tab.id} className={caseTab === tab.id ? 'active' : ''} onClick={() => setCaseTab(tab.id)}>
                <Icon name={tab.icon} size={15} /><span>{tab.label}</span>{tab.count && <small>{tab.count}</small>}
              </button>)}
            </div>

            {caseTab === 'conversation' && <div className="doctor-conversation">
              <div className="doctor-thread">
                <div className="doctor-thread-date" data-preserve-text>Today · {patient.name}’s case</div>
                {thread.map(message => <div key={message.id} className={`doctor-message ${message.from === 'doctor' ? 'from-doctor' : 'from-patient'}`}>
                  <span className="doctor-message-avatar" data-preserve-text>{message.from === 'doctor' ? 'AM' : patient.initials}</span>
                  <div><p data-preserve-text>{message.text}</p><small data-preserve-text>{message.from === 'doctor' ? 'You' : patient.name} · {message.time}</small></div>
                </div>)}
              </div>
              <form className="doctor-reply-form" onSubmit={sendMessage}>
                <div className="doctor-question-tools">
                  <button type="button" className="doctor-question-toggle" onClick={() => setQuestionPickerOpen(current => !current)} aria-expanded={questionPickerOpen}>
                    <Icon name="note" size={15} /> Use a saved question
                  </button>
                  {questionPickerOpen && <div className="doctor-question-picker">
                    <strong>Choose a question to add</strong>
                    <div className="doctor-question-picker-set">
                      <span>{questionSet.name}</span>
                      {questionSet.questions.map((question, index) => <button data-preserve-text type="button" key={`question-${index}`} onClick={() => addQuestionToDraft(question)}>{question}</button>)}
                      <button type="button" className="doctor-question-picker-send" onClick={sendQuestionSet}>Add all questions to current patient</button>
                    </div>
                  </div>}
                </div>
                <textarea data-preserve-text value={messageDraft} onChange={event => setMessageDraft(event.target.value)} rows="2" placeholder={`Message ${patient.name}...`} aria-label={`Message ${patient.name}`} />
                <div className="doctor-reply-actions"><span>Messages are preview-only and are not delivered.</span><button type="submit" disabled={!messageDraft.trim()} aria-label="Send message"><Icon name="send" size={16} /></button></div>
              </form>
            </div>}

            {caseTab === 'profile' && <div className="doctor-profile-tab">
              <div className="doctor-reported-concern"><span><Icon name="note" /></span><div><small>PATIENT-REPORTED CONCERN · SAMPLE</small><p data-preserve-text>{patient.concern}</p></div></div>
              <div className="doctor-profile-grid">
                {[['Age', `${patient.age} years`], ['Gender', patient.gender], ['Height', patient.height], ['Weight', patient.weight]].map(([label, value]) => <div key={label}><small>{label}</small><strong data-preserve-text>{value}</strong></div>)}
              </div>
              <p className="doctor-profile-footnote">These details are examples only. Real patient profile data will appear when connected to your clinic.</p>
              <button className="doctor-action-button" onClick={markReviewed}><Icon name="check" size={16} /> Mark case reviewed</button>
            </div>}

            {caseTab === 'files' && <div className="doctor-files-tab">
              <div className="doctor-files-heading"><strong>{patient.files.length} shared files</strong><span>Sample uploads · Select a file to preview</span></div>
              <div className="doctor-file-grid">{patient.files.map(file => <button key={file.id} className="doctor-file-card" onClick={() => setSelectedFile(file)}>
                <span className={`doctor-file-art ${file.kind}`}><span className="doctor-file-paper"><i /><i /><i /><b>{file.kind === 'image' ? <Icon name="image" size={17} /> : 'RX'}</b></span><small>{file.type}</small></span>
                <span className="doctor-file-copy"><strong data-preserve-text>{file.title}</strong><small data-preserve-text>{file.date}</small></span>
              </button>)}</div>
              <p className="doctor-files-note">Only files shared by this patient for this case are shown here.</p>
            </div>}

            {caseTab === 'summary' && <div className="doctor-summary-tab">
              <div className="doctor-summary-header"><span><Icon name="note" /></span><div><small>CASE SUMMARY · SAMPLE DRAFT</small><strong data-preserve-text>{patient.name}’s visit notes</strong></div></div>
                <div className="doctor-summary-section"><small>What the patient shared</small><p data-preserve-text>{patient.concern}</p></div>
                <div className="doctor-summary-section"><small>Shared files</small><p data-preserve-text>{patient.files.map(file => file.title).join(', ')}</p></div>
              <p className="doctor-summary-disclaimer">Review and edit summaries with the patient before using them for care decisions.</p>
              <div className="doctor-summary-actions"><button className="doctor-action-button secondary" onClick={markReviewed}><Icon name="check" size={16} /> Mark reviewed</button><button className="doctor-action-button" onClick={shareSummary}><Icon name="send" size={15} /> Share with patient</button></div>
              {sharedSummaries.includes(selectedPatientId) && <p className="doctor-shared-label"><Icon name="check" size={14} /> Shared in this preview</p>}
            </div>}
          </section>
        </div>}

        {activeView === 'patients' && <div className="doctor-directory">
          <div className="doctor-directory-toolbar"><div><strong>{filteredPatients.length} patients</strong><span> · Demo directory</span></div><label className="doctor-search directory-search"><Icon name="search" /><input value={patientSearch} onChange={event => setPatientSearch(event.target.value)} placeholder="Search patients or concerns" aria-label="Search patients or concerns" /></label></div>
          <div className="doctor-directory-list">{filteredPatients.map(item => <article key={item.id} className="doctor-directory-card">
            <span className={`doctor-patient-avatar avatar-${item.id}`} data-preserve-text>{item.initials}</span><div className="doctor-directory-person"><strong data-preserve-text>{item.name}</strong><small data-preserve-text>{item.age} years · {item.gender} · Sample patient</small><p data-preserve-text>{item.concern}</p></div>
            <span className={`doctor-status-pill ${reviewedPatients.includes(item.id) ? 'reviewed' : ''}`}>{reviewedPatients.includes(item.id) ? 'Reviewed' : item.status}</span>
            <button onClick={() => { selectPatient(item.id); setActiveView('messages') }}>Open case <Icon name="arrow" size={15} /></button>
          </article>)}
            {!filteredPatients.length && <p className="doctor-empty">No sample patients match your search.</p>}
          </div>
        </div>}

        {activeView === 'appointments' && <div className="doctor-appointments-view">
          <div className="doctor-appointments-header"><div><h2>Upcoming appointments</h2><p>Sample schedule · proposals are not sent to patients</p></div><button className="doctor-schedule-button" onClick={() => setScheduleOpen(true)}><Icon name="plus" size={16} /> Schedule appointment</button></div>
          <div className="doctor-appointment-list">{appointments.map(item => {
            const appointmentPatient = patients.find(entry => entry.id === item.patientId)
            return <article className="doctor-appointment-item" key={item.id}>
              <span className="doctor-appointment-icon"><Icon name="calendar" /></span>
              <div className="doctor-appointment-person"><strong data-preserve-text>{appointmentPatient?.name || 'Sample patient'}</strong><small data-preserve-text>{item.kind} · {item.status}</small></div>
              <div className="doctor-appointment-time"><strong data-preserve-text>{item.date}</strong><small data-preserve-text>{item.time}</small></div>
              <button onClick={() => { selectPatient(item.patientId); setActiveView('messages') }}>Open case <Icon name="arrow" size={14} /></button>
            </article>
          })}
            {!appointments.length && <p className="doctor-empty">No appointments yet. Select a patient to propose a time.</p>}
          </div>
          <div className="doctor-appointment-tip"><span><Icon name="clock" /></span><p><strong>Appointment updates</strong><small>When you propose a time, a message is added to the patient’s preview conversation.</small></p></div>
        </div>}

        {activeView === 'questions' && <div className="doctor-question-sets">
          <div className="doctor-question-sets-heading">
            <div><h2>Your general questions</h2><p>Keep all your usual questions together in one reusable list. Use it with any patient.</p></div>
          </div>
          <div className="doctor-question-set-grid"><article className="doctor-question-set-card">
            <div className="doctor-question-set-card-heading"><span><Icon name="note" size={17} /></span><div><h3>{questionSet.name}</h3><small>{questionSet.questions.length} questions</small></div></div>
            <ol data-preserve-text>{questionSet.questions.map((question, index) => <li key={`question-${index}`}>{question}</li>)}</ol>
            <div className="doctor-question-set-actions">
              <button className="doctor-question-use" onClick={sendQuestionSet}>Use with current patient</button>
              <button onClick={openQuestionEditor}>Edit questions</button>
            </div>
          </article>
          </div>
          <p className="doctor-question-preview-note">This one question list and conversation changes are sample data and are not saved to a database or delivered to patients.</p>
        </div>}
      </div>
    </main>

    {activeView === 'messages' && <aside className="doctor-aside">
      <div className="doctor-aside-heading"><span>PATIENT SNAPSHOT</span><button onClick={() => setCaseTab('profile')} aria-label="Open patient details"><Icon name="arrow" size={16} /></button></div>
      <div className="doctor-aside-patient">
        <span className={`doctor-patient-avatar avatar-${patient.id}`} data-preserve-text>{patient.initials}</span><h2 data-preserve-text>{patient.name}</h2><p>Sample patient · Case details</p>
        <div className="doctor-aside-stats"><div><small>Age</small><strong>{patient.age}</strong></div><div><small>Gender</small><strong data-preserve-text>{patient.gender}</strong></div></div>
        <p className="doctor-aside-concern" data-preserve-text>{patient.concern}</p>
        <button onClick={() => setCaseTab('profile')}>View full profile <Icon name="arrow" size={14} /></button>
      </div>
      <div className="doctor-aside-files">
        <div className="doctor-aside-title"><strong>Shared files</strong><button onClick={() => setCaseTab('files')}>See all</button></div>
        {patient.files.map(file => <button key={file.id} className="doctor-aside-file" onClick={() => setSelectedFile(file)}>
          <span className={`doctor-aside-file-icon ${file.kind}`}><Icon name={file.kind === 'image' ? 'image' : 'files'} size={16} /></span><span><strong data-preserve-text>{file.title}</strong><small data-preserve-text>{file.type} · {file.date}</small></span><Icon name="arrow" size={14} />
        </button>)}
      </div>
      <div className="doctor-aside-appointment">
        <div className="doctor-aside-title"><strong>Next appointment</strong><Icon name="calendar" size={16} /></div>
        {patientAppointments.length ? patientAppointments.map(item => <p data-preserve-text key={item.id}><strong>{item.date} · {item.time}</strong><small>{item.kind} · {item.status}</small></p>) : <p><strong>Not scheduled</strong><small>Propose a time to this patient.</small></p>}
        <button onClick={() => setScheduleOpen(true)}>Schedule with <span data-preserve-text>{patient.name.split(' ')[0]}</span></button>
      </div>
    </aside>}

    {scheduleOpen && <div className="doctor-modal-backdrop" role="presentation" onClick={() => setScheduleOpen(false)}>
      <section className="doctor-schedule-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-title" onClick={event => event.stopPropagation()}>
        <button className="doctor-modal-close" onClick={() => setScheduleOpen(false)} aria-label="Close appointment form"><Icon name="close" /></button>
        <span className="doctor-modal-icon"><Icon name="calendar" size={21} /></span>
        <p className="doctor-eyebrow">APPOINTMENT PROPOSAL · PREVIEW</p><h2 id="schedule-title">Schedule with <span data-preserve-text>{patient.name}</span></h2>
        <p className="doctor-modal-description">Choose a time and add a message. The proposal will appear in this sample conversation only.</p>
        <form className="doctor-schedule-form" onSubmit={scheduleAppointment}>
          <label>Appointment type<select value={scheduleType} onChange={event => setScheduleType(event.target.value)}><option>Video consultation</option><option>Clinic visit</option><option>Phone consultation</option></select></label>
          <div className="doctor-schedule-fields"><label>Date<input type="date" value={scheduleDate} min={new Date().toISOString().slice(0, 10)} onChange={event => setScheduleDate(event.target.value)} required /></label><label>Time<input type="time" value={scheduleTime} onChange={event => setScheduleTime(event.target.value)} required /></label></div>
          <label>Message to patient <textarea value={scheduleNote} onChange={event => setScheduleNote(event.target.value)} rows="2" placeholder="Add a short note (optional)" /></label>
          <div className="doctor-schedule-actions"><button type="button" onClick={() => setScheduleOpen(false)}>Cancel</button><button type="submit">Prepare proposal <Icon name="send" size={15} /></button></div>
        </form>
      </section>
    </div>}

    {questionModalOpen && <div className="doctor-modal-backdrop" role="presentation" onClick={() => setQuestionModalOpen(false)}>
      <section className="doctor-schedule-modal doctor-question-modal" role="dialog" aria-modal="true" aria-labelledby="question-set-title" onClick={event => event.stopPropagation()}>
        <button className="doctor-modal-close" onClick={() => setQuestionModalOpen(false)} aria-label="Close question set form"><Icon name="close" /></button>
        <span className="doctor-modal-icon"><Icon name="note" size={21} /></span>
        <p className="doctor-eyebrow">REUSABLE QUESTIONS · PREVIEW</p><h2 id="question-set-title">Edit general questions</h2>
        <p className="doctor-modal-description">Update the questions in your one reusable list. Add one question per line.</p>
        <form className="doctor-schedule-form doctor-question-editor" onSubmit={saveQuestionSet}>
          <label>Questions<textarea data-preserve-text value={questionSetText} onChange={event => setQuestionSetText(event.target.value)} rows="6" placeholder={'When did this begin?\nWhat makes it better or worse?'} required /></label>
          <div className="doctor-schedule-actions"><button type="button" onClick={() => setQuestionModalOpen(false)}>Cancel</button><button type="submit">Save questions <Icon name="check" size={15} /></button></div>
        </form>
      </section>
    </div>}

    {selectedFile && <div className="doctor-modal-backdrop" role="presentation" onClick={() => setSelectedFile(null)}>
      <section className="doctor-file-modal" role="dialog" aria-modal="true" aria-labelledby="file-title" onClick={event => event.stopPropagation()}>
        <button className="doctor-modal-close" onClick={() => setSelectedFile(null)} aria-label="Close file preview"><Icon name="close" /></button>
        <div className={`doctor-file-art modal-art ${selectedFile.kind}`}><span className="doctor-file-paper"><i /><i /><i /><b>{selectedFile.kind === 'image' ? <Icon name="image" size={27} /> : 'RX'}</b></span></div>
        <p className="doctor-eyebrow" data-preserve-text>SHARED BY {patient.name.toUpperCase()} · SAMPLE</p><h2 id="file-title" data-preserve-text>{selectedFile.title}</h2><p data-preserve-text>{selectedFile.type} · {selectedFile.date}</p>
        <span className="doctor-file-modal-note">This placeholder preview does not contain a real patient record.</span>
      </section>
    </div>}
  </div></LocalizedTree>
}
