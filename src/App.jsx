import { useEffect, useState } from 'react'
import { languages, text } from './content.js'
import { more } from './more.js'
import logo from '../HomeoCliniQ-logo.png'
import AuthPage from './AuthPage.jsx'
import OnboardingPage from './OnboardingPage.jsx'
import PatientDashboard from './PatientDashboard.jsx'
import DoctorDashboard from './DoctorDashboard.jsx'
import PrivacyPolicyPage from './PrivacyPolicyPage.jsx'
import { LocalizedTree } from './localization.jsx'
import { supabase } from './supabase.js'

// Free Unsplash photos. Replace any ID, or use '/photos/your.jpg'
const u = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=75&w=${w}`
const slides = ['1554200991-de2527940354', '1624272864537-8ecc72b67958', '1758691462666-6470b740f544']
const P = { doc: '1758691462482-2b6ccbaefa6e', why: '1758691463331-2ac00e6f676f',
  hi5: '1708687045030-26702e62fc65', jars: '1545840716-c82e9eec6930', pour: '1492552181161-62217fc3076d' }
const featureImages = [
  { src: u('1599008633840-052c7f756385'), alt: 'An open notebook and pen on a table', caption: 'Share your concerns from home, before your visit.' },
  { src: u('1579684385127-1ef15d508118'), alt: 'Medical team looking down in an operating room', caption: 'Your story is organized so your doctor can see what matters to you.' },
  { src: u('1758691461990-03b49d969495'), alt: 'A patient form being filled out during a consultation', caption: 'Guided prompts help capture details you might forget during a short visit.' },
  { src: u('1593697972496-8f31cba830f2'), alt: 'A person speaking into a microphone beside a phone', caption: 'Speak in your own words, without rushing or medical terms.' },
  { src: u('1654610285929-a1b63280dd60'), alt: 'Pastel folders representing saved records', caption: 'Keep a clear summary to carry your story into future visits.' }
]

const Img = ({ id, src, alt = '', w, c = '' }) => <div className={'ph ' + c}><img src={src || u(id, w)} alt={alt} onError={e => e.target.remove()} /></div>
const Go = ({ href, children, c = '' }) => <a className={'pill ' + c} href={href}>{children}<i aria-hidden="true">→</i></a>

function OAuthCallback() {
  useEffect(() => {
    const completeGoogleSignIn = async () => {
      if (!supabase) {
        window.location.replace('/login?role=patient')
        return
      }

      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) {
          window.location.replace('/login?role=patient&oauth_error=1')
          return
        }
      }

      const { data: { user }, error } = await supabase.auth.getUser()
      if (error || !user) {
        window.location.replace('/login?role=patient&oauth_error=1')
        return
      }

      const role = sessionStorage.getItem('homeocliniq_oauth_role') === 'doctor' ? 'doctor' : 'patient'
      const intent = sessionStorage.getItem('homeocliniq_oauth_intent') === 'signup' ? 'signup' : 'login'
      sessionStorage.removeItem('homeocliniq_oauth_role')
      sessionStorage.removeItem('homeocliniq_oauth_intent')

      if (user.user_metadata?.role !== role) {
        await supabase.auth.updateUser({ data: { ...user.user_metadata, role } })
      }

      if (intent === 'signup') {
        window.location.replace(`/onboarding?role=${role}`)
      } else {
        window.location.replace(role === 'doctor' ? '/doctor-dashboard' : '/dashboard')
      }
    }

    void completeGoogleSignIn()
  }, [])

  return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Completing Google sign-in...</main>
}

export default function App() {
  const authPath = window.location.pathname.replace(/\/+$/, '')
  const [lang, setLang] = useState(() => {
    const savedLanguage = window.localStorage.getItem('homeocliniq-language')
    return languages.some(([code]) => code === savedLanguage) ? savedLanguage : 'en'
  })
  const changeLanguage = language => {
    window.localStorage.setItem('homeocliniq-language', language)
    setLang(language)
  }
  const [slide, setSlide] = useState(0)
  const [val, setVal] = useState(1)
  const [guideStep, setGuideStep] = useState(-1)
  const t = text.en
  const x = more.en
  const ids = ['about', 'why', 'reviews', 'contact']
  const label = i => <span className="label">✦ {x.lab[i]}</span>

  useEffect(() => {
    window.localStorage.setItem('homeocliniq-language', lang)
    document.documentElement.lang = lang
    document.documentElement.dir = ['ks', 'sd', 'ur'].includes(lang) ? 'rtl' : 'ltr'
  }, [lang])
  useEffect(() => {
    if (authPath) return
    const guideVideos = [
      '/photos/gemini-generated-user-guide.mp4',
      '/photos/gemini-generated-user-guide-summary.mp4',
      '/photos/user-guide-step-2-upload.mp4',
      '/photos/user-guide-step-3-summary.mp4'
    ]
    guideVideos.forEach(src => {
      fetch(src, { cache: 'force-cache' }).catch(() => {})
    })
  }, [authPath])
  useEffect(() => {
    if (!authPath) document.title = `HomeoCliniQ | ${t.h1}`
  }, [authPath, t.h1])
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
    }), { threshold: 0.15 })
    document.querySelectorAll('.reveal').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const id = setTimeout(() => setSlide((slide + 1) % slides.length), 5000)
    return () => clearTimeout(id)
  }, [slide])
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setTimeout(() => setVal(value => (value + 1) % featureImages.length), 5000)
    return () => clearTimeout(id)
  }, [val])

  if (authPath === '/dashboard') {
    const previewMode = new URLSearchParams(window.location.search).get('preview') === '1'
    return <PatientDashboard previewMode={previewMode} locale={lang} onLocaleChange={changeLanguage} />
  }
  if (authPath === '/privacy') return <PrivacyPolicyPage />
  if (authPath === '/auth/callback') return <OAuthCallback />
  if (authPath === '/doctor-dashboard') return <DoctorDashboard locale={lang} onLocaleChange={changeLanguage} />
  if (authPath === '/onboarding') {
    const role = new URLSearchParams(window.location.search).get('role')
    return <OnboardingPage initialRole={role} locale={lang} onLocaleChange={changeLanguage} />
  }
  if (authPath === '/login' || authPath === '/signup') {
    const role = new URLSearchParams(window.location.search).get('role')
    return <AuthPage mode={authPath.slice(1)} initialRole={role} locale={lang} />
  }

  return <LocalizedTree locale={lang}><>
    <header className="hero">
      {slides.map((id, i) => <Img key={id} id={id} w={1800} c={i === slide ? 'bg on' : 'bg'} />)}
      <nav>
        <div className="brand"><span className="logo-mark" aria-hidden="true"><img src={logo} alt="" /></span><span>HomeoClini<span className="brand-q">Q</span></span></div>
        <div className="links">{ids.map((id, i) => <a key={id} href={'#' + id}>{t.nav[i]}</a>)}</div>
        <div className="tools">
          <select aria-label="Language" value={lang} onChange={e => changeLanguage(e.target.value)}>
            {languages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <Go href="/login?role=patient">{t.patient}</Go><a className="pill ghost" href="/login?role=doctor">{t.doctor}</a>
        </div>
      </nav>
      <div className="intro">
        <small><span className="dots" aria-hidden="true">{[P.doc, P.why, P.hi5].map(id => <b key={id}><img src={u(id, 96)} alt="" /></b>)}</span>{t.trust}</small>
        <h1>{t.h1}</h1>
        <Go href="#about">{t.cta}</Go>
      </div>
      <div className="bottom">
        <div className="care"><h3>{x.care[0]}</h3><p>{x.care[1]}</p></div>
        <div className="glass"><span>{t.note[0]}</span><strong>{x.steps[0]}</strong><p>{x.steps[1]}</p></div>
        <div className="glass chips">{t.list.slice(0, 3).map((c, i) => <button key={i} className={val === i ? 'on' : ''} onClick={() => setVal(i)}>{c}</button>)}</div>
      </div>
      <div className="bars">{slides.map((_, i) => <button key={i} aria-label={'Slide ' + (i + 1)} className={i === slide ? 'on' : ''} onClick={() => setSlide(i)} />)}</div>
    </header>

    <main>
      <section id="about" className="reveal about">
        <div className="guide-space">
          {guideStep < 0 && <video autoPlay loop muted playsInline preload="auto" aria-label="HomeoCliniQ user guide">
            <source src="/photos/gemini-generated-user-guide.mp4" type="video/mp4" />
            Your browser does not support video playback.
          </video>}
          {guideStep === 0 && <video autoPlay loop muted playsInline preload="auto" aria-label="Demonstration of telling the chatbot what is troubling you">
            <source src="/photos/gemini-generated-user-guide-summary.mp4" type="video/mp4" />
            Your browser does not support video playback.
          </video>}
          {guideStep === 1 && <video autoPlay loop muted playsInline preload="auto" aria-label="Demonstration of sharing photos and medical records">
            <source src="/photos/user-guide-step-2-upload.mp4" type="video/mp4" />
            Your browser does not support video playback.
          </video>}
          {guideStep === 2 && <video autoPlay loop muted playsInline preload="auto" aria-label="Demonstration of reviewing a patient case summary">
            <source src="/photos/user-guide-step-3-summary.mp4" type="video/mp4" />
            Your browser does not support video playback.
          </video>}
          {guideStep === 3 && <video autoPlay loop muted playsInline preload="auto" aria-label="Demonstration of saving a patient case summary">
            <source src="/photos/gemini-generated-user-guide-summary.mp4" type="video/mp4" />
            Your browser does not support video playback.
          </video>}
        </div>
        <div className="about-copy">
          {label(0)}
          <div className="guide-copy" aria-live="polite" aria-atomic="true">
            {guideStep < 0 ? <>
              <h2 className="lead">{t.about}</h2>
            </> : <>
              <p className="guide-count">0{guideStep + 1} / 04</p>
              <h2 className="lead">{t.guide[guideStep].title}</h2>
              <p className="guide-description">{t.guide[guideStep].description}</p>
            </>}
          </div>
          <div className="guide-controls">
            <button disabled={guideStep < 0} onClick={() => setGuideStep(step => Math.max(-1, step - 1))} aria-label="Previous guide step">←</button>
            <div className="guide-progress" aria-hidden="true">{t.guide.map((_, i) => <span key={i} className={i <= guideStep ? 'on' : ''} />)}</div>
            <button disabled={guideStep >= t.guide.length - 1} onClick={() => setGuideStep(step => Math.min(t.guide.length - 1, step + 1))} aria-label="Next guide step">→</button>
          </div>
        </div>
      </section>

      <section id="why" className="reveal">
        <div className="head"><div>{label(1)}<h2>{t.why}</h2></div><p>{x.why}</p></div>
        <div className="why">
          <div><p className="count">0{val + 1} / 05</p>
            <ul>{t.list.map((item, i) => <li key={i}><button className={i === val ? 'on' : ''} onClick={() => setVal(i)}>{item}</button></li>)}</ul>
            <Go href="/login?role=patient" c="solid">{t.patient}</Go>
          </div>
          <Img key={val} src={featureImages[val].src} alt={featureImages[val].alt} c="tall feature-image" />
          <div className="quote"><h3 key={val} className="feature-caption">{featureImages[val].caption}</h3><div>{t.list.map((c, i) => <span key={i} className={i === val ? 'on' : ''}>{c}</span>)}</div></div>
        </div>
        <div className="differentiators">
          <h3>{x.differentiatorTitle}</h3>
          <div className="differentiator-grid">
            {x.differentiators.map(([title, description], i) => <article key={title} className="differentiator-card">
              <span aria-hidden="true">0{i + 1}</span>
              <div><h4>{title}</h4><p>{description}</p></div>
            </article>)}
          </div>
        </div>
      </section>

      <section id="reviews" className="reveal center">
        {label(2)}<h2>{t.foot}</h2>
        <div className="grid">{t.reviews.map((r, i) => <figure key={i} className={i === 1 ? 'card feature' : 'card'}>
          {i === 1 && <Img id={P.jars} w={700} c="bg on" />}
          <div className="stars" aria-label="5 out of 5">★★★★★</div>
          <blockquote>{r}</blockquote>
          <figcaption>{t.roles[i]}</figcaption>
        </figure>)}</div>
      </section>

    </main>

    <footer id="contact" className="reveal">
      <div><h2>{x.stay}</h2>
        <p className="developer-contact">Contact the developer</p>
        <form onSubmit={e => {
          e.preventDefault()
          const message = new FormData(e.currentTarget).get('message')
          const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent('mondalrupam535@gmail.com')}&su=${encodeURIComponent('HomeoCliniQ developer message')}&body=${encodeURIComponent(String(message || '').trim())}`
          const composeWindow = window.open(gmailComposeUrl, '_blank', 'noopener,noreferrer')
          if (!composeWindow) {
            window.location.href = `mailto:mondalrupam535@gmail.com?subject=${encodeURIComponent('HomeoCliniQ developer message')}&body=${encodeURIComponent(String(message || '').trim())}`
          }
        }}><input name="message" required placeholder="Your message" aria-label="Your message" /><button>Send</button></form>
        <p className="developer-email-fallback">Or email <a href="mailto:mondalrupam535@gmail.com">mondalrupam535@gmail.com</a></p>
      </div>
      <div>{ids.map((id, i) => <a key={id} href={'#' + id}>{t.nav[i]}</a>)}<a href="/privacy">Privacy Policy</a></div>
      <div><a href="/login?role=patient">{t.patient}</a><a href="/login?role=doctor">{t.doctor}</a></div>
      <address>Developed by Rupam</address>
    </footer>
  </></LocalizedTree>
}
