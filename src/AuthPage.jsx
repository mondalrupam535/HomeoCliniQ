import { useEffect, useState } from 'react'
import './auth.css'
import { LocalizedTree, localizeValue } from './localization.jsx'
import { isSupabaseConfigured, supabase } from './supabase.js'

function getAuthErrorMessage(error) {
  const message = error?.message || 'Authentication failed. Please try again.'
  const normalized = message.toLowerCase()

  if (normalized.includes('email address not authorized')) {
    return 'Supabase rejected the email: its default sender only delivers to project team addresses. Configure custom SMTP in Supabase Auth settings to email other users.'
  }
  if (normalized.includes('rate limit')) {
    return 'Supabase email sending is rate-limited. Try again later or configure a custom SMTP provider.'
  }
  return message
}

export default function AuthPage({ mode, initialRole, locale }) {
  const [role, setRole] = useState(initialRole === 'doctor' ? 'doctor' : 'patient')
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [noticeType, setNoticeType] = useState('error')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPasswordReset, setIsPasswordReset] = useState(() => (
    mode === 'login' && new URLSearchParams(window.location.search).get('recovery') === '1'
  ))
  const isSignup = mode === 'signup'
  const roleName = role === 'doctor' ? 'doctor' : 'patient'
  const title = isPasswordReset ? 'Reset Password' : isSignup ? 'Create Account' : 'Welcome Back!'

  useEffect(() => {
    document.body.classList.add('auth-body')
    document.title = `${localizeValue(title, locale)} | HomeoCliniQ`
    return () => document.body.classList.remove('auth-body')
  }, [locale, title])

  const showNotice = (message, type = 'error') => {
    setNotice(message)
    setNoticeType(type)
  }

  const handleSubmit = async event => {
    event.preventDefault()
    if (!isSupabaseConfigured || !supabase) {
      showNotice('Supabase is not configured. Add the project URL and anon/publishable key to .env.local.')
      return
    }

    const formData = new FormData(event.currentTarget)
    const submittedEmail = String(formData.get('email') || email).trim()
    const password = String(formData.get('password') || '')
    const confirmPassword = String(formData.get('confirmPassword') || '')

    if ((isSignup || isPasswordReset) && password !== confirmPassword) {
      showNotice('The passwords do not match.')
      return
    }

    setNotice('')
    setIsSubmitting(true)
    try {
      if (isPasswordReset) {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        setIsPasswordReset(false)
        window.history.replaceState(null, '', `/login?role=${role}`)
        showNotice('Your password has been updated. Sign in with your new password.', 'success')
        return
      }

      if (isSignup) {
        const fullName = String(formData.get('name') || '').trim()
        if (!fullName) {
          showNotice('Enter your full name.')
          return
        }

        const { data, error } = await supabase.auth.signUp({
          email: submittedEmail,
          password,
          options: {
            data: { full_name: fullName, role },
            emailRedirectTo: `${window.location.origin}/onboarding?role=${role}`
          }
        })
        if (error) throw error
        if (!data.user) throw new Error('Supabase did not return a user after signup.')
        if (!data.session) {
          throw new Error('Supabase did not start a session. If you already have an account, sign in; otherwise check the project email-confirmation setting.')
        }
        window.location.href = `/onboarding?role=${role}`
        return
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: submittedEmail,
        password
      })
      if (error) throw error
      if (!data.user) throw new Error('Supabase did not return a user after sign-in.')

      const accountRole = ['patient', 'doctor'].includes(data.user.user_metadata?.role)
        ? data.user.user_metadata.role
        : role
      window.location.href = accountRole === 'doctor' ? '/doctor-dashboard' : '/dashboard'
    } catch (error) {
      showNotice(getAuthErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotPassword = async () => {
    if (!isSupabaseConfigured || !supabase) {
      showNotice('Supabase is not configured. Add the project URL and anon/publishable key to .env.local.')
      return
    }
    if (!email.trim()) {
      showNotice('Enter your email address first.')
      return
    }

    setNotice('')
    setIsSubmitting(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login?role=${role}&recovery=1`
      })
      if (error) throw error
      showNotice('If an account exists for this address, a password-reset email has been sent. Check your inbox and spam folder.', 'success')
    } catch (error) {
      showNotice(getAuthErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured || !supabase) {
      showNotice('Supabase is not configured. Add the project URL and anon/publishable key to .env.local.')
      return
    }

    setNotice('')
    setIsSubmitting(true)
    try {
      sessionStorage.setItem('homeocliniq_oauth_role', role)
      sessionStorage.setItem('homeocliniq_oauth_intent', isSignup ? 'signup' : 'login')
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
        }
      })
      if (error) throw error
    } catch (error) {
      showNotice(getAuthErrorMessage(error))
      setIsSubmitting(false)
    }
  }

  return <LocalizedTree locale={locale}><main className="auth-page">
    <div className="auth-shell">
      <aside className="auth-visual">
        <img className="auth-tile" src="/tile-reference.png" alt="" aria-hidden="true" />
        <img className="auth-photo" src="/nurse-reference.png" alt="Healthcare professional holding a clipboard" />
        <div className="auth-message">
          <span className="auth-quote-mark" aria-hidden="true">“</span>
          <h2>Putting<br />People first<br />in<br />Every<br />Healthcare<br />Moment</h2>
        </div>
      </aside>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          {!isPasswordReset && <div className="auth-role-switch" role="group" aria-label="Choose account type">
            {['patient', 'doctor'].map(option => <button
              key={option}
              type="button"
              className={role === option ? 'selected' : ''}
              aria-pressed={role === option}
              disabled={isSubmitting}
              onClick={() => { setRole(option); setNotice('') }}
            >{option === 'patient' ? 'Patient' : 'Doctor'}</button>)}
          </div>}

          <h1>{title}</h1>
          <p className="auth-subtitle">{isPasswordReset
            ? 'Choose a new password for your account.'
            : isSignup
              ? `Create a ${roleName} account to get started with HomeoCliniQ.`
              : 'Enter your email and password.'}</p>
          {isSignup && <p className="auth-notice info" role="note">Email verification is disabled, so no confirmation email will be sent. Use an address you control for password recovery.</p>}
          {notice && <p className={`auth-notice ${noticeType}`} role="status">{notice}</p>}

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && <label>
              <span className="auth-field-label">Full name</span>
              <input type="text" name="name" autoComplete="name" placeholder="Enter your full name" required disabled={isSubmitting} />
            </label>}
            {!isPasswordReset && <label className="auth-field">
              <span className="auth-field-label">Email address</span>
              <span className="auth-input-wrap">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3" /><path d="m5 7 7 5.5L19 7" /></svg>
                <input type="email" name="email" autoComplete="email" placeholder="Enter Email Id" value={email} onChange={event => setEmail(event.target.value)} required disabled={isSubmitting} />
              </span>
            </label>}
            <label className="auth-field">
              <span className="auth-field-label">{isPasswordReset ? 'New password' : 'Password'}</span>
              <span className="auth-input-wrap">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></svg>
                <input type="password" name="password" autoComplete={isSignup || isPasswordReset ? 'new-password' : 'current-password'} placeholder={isPasswordReset ? 'Enter a new password' : 'Enter Password'} minLength={8} required disabled={isSubmitting} />
              </span>
            </label>
            {(isSignup || isPasswordReset) && <label>
              <span className="auth-field-label">Confirm password</span>
              <input type="password" name="confirmPassword" autoComplete="new-password" placeholder="Confirm your password" minLength={8} required disabled={isSubmitting} />
            </label>}
            {!isSignup && !isPasswordReset && <button className="auth-forgot" type="button" disabled={isSubmitting} onClick={() => void handleForgotPassword()}>Forgot password?</button>}
            <button className="auth-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Please wait...'
                : isPasswordReset
                  ? 'Update password'
                  : isSignup
                    ? 'Create account'
                    : 'Sign in'}
            </button>
          </form>
          {!isPasswordReset && <>
            <div className="auth-divider"><span />OR<span /></div>
            <div className="auth-socials">
              <button
                className="auth-google"
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleGoogleSignIn()}
              >
                <span className="google-g" aria-hidden="true">G</span>Google
              </button>
              <button className="auth-facebook" type="button" disabled title="Facebook sign-in is not configured for this project">
                <span aria-hidden="true">f</span>Facebook
              </button>
            </div>
            <p className="auth-switch">{isSignup ? 'Already have an account?' : 'Don’t have an account?'}
              {' '}<a href={`/${isSignup ? 'login' : 'signup'}?role=${role}`}>{isSignup ? 'Sign in' : 'Register now'}</a>
            </p>
          </>}
          {isPasswordReset && <p className="auth-switch"><a href={`/login?role=${role}`}>Back to sign in</a></p>}
        </div>
      </section>
    </div>
  </main></LocalizedTree>
}
