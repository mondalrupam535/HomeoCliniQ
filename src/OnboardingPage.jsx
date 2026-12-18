import { useEffect, useRef, useState } from 'react'
import './onboarding.css'
import { LocalePicker, LocalizedTree, localizeValue } from './localization.jsx'
import { supabase } from './supabase.js'

const profilePhotoBucket = 'patient-gallery'
const allowedProfilePhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const profilePhotoExtensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}
const maxProfilePhotoBytes = 5 * 1024 * 1024

export default function OnboardingPage({ initialRole, locale, onLocaleChange }) {
  const role = initialRole === 'doctor' ? 'doctor' : 'patient'
  const isDoctor = role === 'doctor'
  const [authUser, setAuthUser] = useState(null)
  const [patientProfile, setPatientProfile] = useState(null)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const avatarPreviewUrlRef = useRef('')

  useEffect(() => {
    document.body.classList.add('onboarding-body')
    document.title = `${localizeValue('Profile setup', locale)} | HomeoCliniQ`
    let active = true
    const loadProfile = async () => {
      if (!supabase) {
        setNotice('Supabase is not configured. Add the project URL and anon/publishable key to .env.local.')
        setIsLoading(false)
        return
      }
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error) {
        setNotice(error.message)
        setIsLoading(false)
        return
      }
      if (!user) {
        window.location.href = `/login?role=${role}`
        return
      }
      if (!active) return
      setAuthUser(user)
      if (!isDoctor) {
        const { data, error: profileError } = await supabase
          .from('patient_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle()
        if (profileError) {
          setNotice(`Could not load your profile: ${profileError.message}`)
        } else {
          setPatientProfile(data)
          if (data?.avatar_path) {
            const { data: avatar, error: avatarError } = await supabase
              .storage.from(profilePhotoBucket).createSignedUrl(data.avatar_path, 3600)
            if (avatarError) {
              setNotice(`Could not load your profile photo: ${avatarError.message}`)
            } else if (active) {
              setAvatarUrl(avatar.signedUrl)
            }
          }
        }
      }
      setIsLoading(false)
    }
    void loadProfile()
    return () => {
      active = false
      document.body.classList.remove('onboarding-body')
    }
  }, [locale])

  useEffect(() => () => {
    if (avatarPreviewUrlRef.current) URL.revokeObjectURL(avatarPreviewUrlRef.current)
  }, [])

  const handleAvatarChange = event => {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    if (!allowedProfilePhotoTypes.has(file.type) || file.size > maxProfilePhotoBytes) {
      if (avatarPreviewUrlRef.current) URL.revokeObjectURL(avatarPreviewUrlRef.current)
      avatarPreviewUrlRef.current = ''
      setAvatarFile(null)
      setAvatarPreviewUrl('')
      setNotice('Choose a JPG, PNG, WebP, or GIF image smaller than 5 MB.')
      event.currentTarget.value = ''
      return
    }

    if (avatarPreviewUrlRef.current) URL.revokeObjectURL(avatarPreviewUrlRef.current)
    avatarPreviewUrlRef.current = URL.createObjectURL(file)
    setAvatarFile(file)
    setAvatarPreviewUrl(avatarPreviewUrlRef.current)
    setNotice('')
    event.currentTarget.value = ''
  }

  const handleSubmit = async event => {
    event.preventDefault()
    if (!authUser || !supabase) {
      setNotice('Sign in before saving your profile.')
      return
    }
    if (!isDoctor) {
      const formData = new FormData(event.currentTarget)
      const previousAvatarPath = patientProfile?.avatar_path || null
      let uploadedAvatarPath = null
      const profile = {
        user_id: authUser.id,
        full_name: String(formData.get('name') || '').trim(),
        age: Number(formData.get('age')),
        gender: String(formData.get('gender') || 'prefer-not-to-say'),
        height_cm: formData.get('height') ? Number(formData.get('height')) : null,
        weight_kg: formData.get('weight') ? Number(formData.get('weight')) : null,
        doctor_id: String(formData.get('doctorId') || ''),
        updated_at: new Date().toISOString()
      }
      setIsSaving(true)
      setNotice('')
      try {
        if (avatarFile) {
          const extension = profilePhotoExtensions[avatarFile.type]
          const newAvatarPath = `${authUser.id}/profile/${crypto.randomUUID()}.${extension}`
          const { error: uploadError } = await supabase.storage.from(profilePhotoBucket).upload(
            newAvatarPath,
            avatarFile,
            { cacheControl: '3600', contentType: avatarFile.type, upsert: false }
          )
          if (uploadError) throw uploadError
          uploadedAvatarPath = newAvatarPath
          profile.avatar_path = uploadedAvatarPath
        } else {
          profile.avatar_path = previousAvatarPath
        }

        const { error } = await supabase.from('patient_profiles').upsert(profile, { onConflict: 'user_id' })
        if (error) throw error
        setPatientProfile(profile)
        if (uploadedAvatarPath) setAvatarFile(null)
      } catch (error) {
        setIsSaving(false)
        if (uploadedAvatarPath) {
          const { error: cleanupError } = await supabase.storage.from(profilePhotoBucket).remove([uploadedAvatarPath])
          setNotice(`Could not save your profile: ${error.message}${cleanupError ? ` The new photo could not be removed: ${cleanupError.message}` : ''}`)
        } else {
          setNotice(`Could not save your profile: ${error.message}`)
        }
        return
      }

      if (uploadedAvatarPath && previousAvatarPath) {
        const { error: removeError } = await supabase.storage.from(profilePhotoBucket).remove([previousAvatarPath])
        if (removeError) {
          setNotice(`Your profile was saved, but the previous photo could not be removed: ${removeError.message}`)
          setIsSaving(false)
          return
        }
      }
      window.location.href = '/dashboard'
      return
    }
    window.location.href = '/doctor-dashboard'
  }

  const patientName = patientProfile?.full_name || authUser?.user_metadata?.full_name || ''
  const patientInitials = patientName.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'P'
  const displayedAvatarUrl = avatarPreviewUrl || avatarUrl

  return <LocalizedTree locale={locale}><main className="onboarding-page">
    <header className="onboarding-header">
      <a className="onboarding-brand" href="/">HomeoClini<span className="brand-q">Q</span></a>
      <LocalePicker locale={locale} onChange={onLocaleChange} />
      <div className="onboarding-progress">
        <span>Profile setup</span>
        <div><i /></div>
        <span>Step 1 of 1</span>
      </div>
    </header>

    <div className="onboarding-shell">
      <aside className={`onboarding-intro${isDoctor ? '' : ' onboarding-intro--patient'}`}>
        <p className="onboarding-eyebrow">{isDoctor ? 'DOCTOR ONBOARDING' : 'PATIENT ONBOARDING'}</p>
        <h1>{isDoctor ? 'Set up your practice' : 'Help your doctor prepare'}</h1>
        <p>{isDoctor
          ? 'Add your clinic details so patients know where to find you and how to get in touch.'
          : 'A few basic details can help your doctor understand your needs before your visit.'}</p>
        <div className="onboarding-note">
          <span aria-hidden="true">i</span>
          <p>{isDoctor
            ? 'You can review these details before they are shared with patients.'
            : 'Only share health details that are relevant to your care. You can leave optional fields blank.'}</p>
        </div>
        {!isDoctor && <a className="onboarding-photo-credit" href="https://unsplash.com/photos/doctor-writing-notes-while-patient-sits-opposite-XjpH81N6rDc" target="_blank" rel="noreferrer">Photo by Vitaly Gariev / Unsplash</a>}
      </aside>

      <section className="onboarding-form-panel">
        <div className="onboarding-form-heading">
          <p className="onboarding-step-label">PROFILE DETAILS</p>
          <h2>{isDoctor ? 'Clinic information' : 'About you'}</h2>
          <p>{isDoctor
            ? 'Tell us about your chamber and preferred contact details.'
            : 'These details help personalise your check-up experience.'}</p>
        </div>

        <form className="onboarding-form" onSubmit={handleSubmit}>
          {isLoading ? <p role="status">Loading your account…</p> : isDoctor ? <>
            <label>
              Clinic or chamber name
              <input name="clinicName" type="text" autoComplete="organization" placeholder="e.g. Greenview Clinic" required />
            </label>
            <label>
              Chamber address
              <textarea name="chamberAddress" autoComplete="street-address" rows="3" placeholder="Street address, area, and nearby landmark" required />
            </label>
            <div className="onboarding-field-grid">
              <label>
                Contact phone
                <input name="phone" type="tel" autoComplete="tel" placeholder="Phone number" required />
              </label>
              <label>
                Contact email
                <input name="email" type="email" autoComplete="email" placeholder="Clinic email" required />
              </label>
            </div>
          </> : <>
            <div className="onboarding-avatar-field">
              <span className="onboarding-avatar-label">Profile picture <span className="optional">(optional)</span></span>
              <div className="onboarding-avatar-control">
                <span className="onboarding-avatar-preview">
                  {displayedAvatarUrl
                    ? <img src={displayedAvatarUrl} alt="Profile picture preview" />
                    : <span aria-hidden="true">{patientInitials}</span>}
                </span>
                <div className="onboarding-avatar-upload">
                  <div className="onboarding-avatar-copy">
                    <strong title={avatarFile?.name || undefined}>
                      {avatarFile?.name || (patientProfile?.avatar_path ? 'Profile photo saved' : 'No photo selected')}
                    </strong>
                    <span id="profile-photo-help" className="onboarding-field-help">JPG, PNG, WebP, or GIF · up to 5 MB</span>
                  </div>
                  <label className="onboarding-avatar-button" htmlFor="profile-photo">Choose photo</label>
                  <input
                    id="profile-photo"
                    name="profilePhoto"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    aria-describedby="profile-photo-help"
                    onChange={handleAvatarChange}
                  />
                </div>
              </div>
            </div>
            <label>
              Full name
              <input name="name" type="text" autoComplete="name" defaultValue={patientName} placeholder="Your full name" required />
            </label>
            <label>
              Doctor to connect with
              <select name="doctorId" defaultValue={patientProfile?.doctor_id || ''} required>
                <option value="" disabled>Select a doctor</option>
                <option value="preview-doctor">Demo doctor profile (preview only)</option>
              </select>
              <span className="onboarding-field-help">Real doctor profiles will appear here once the doctor directory is connected.</span>
            </label>
            <div className="onboarding-field-grid">
              <label>
                Age
                <input name="age" type="number" min="0" max="120" inputMode="numeric" defaultValue={patientProfile?.age ?? ''} placeholder="Age in years" required />
              </label>
              <label>
                Gender <span className="optional">(optional)</span>
                <select name="gender" defaultValue={patientProfile?.gender || 'prefer-not-to-say'}>
                  <option value="">Choose if you wish</option>
                  <option value="woman">Woman</option>
                  <option value="man">Man</option>
                  <option value="nonbinary">Non-binary</option>
                  <option value="self-describe">Self-describe</option>
                  <option value="prefer-not-to-say">Prefer not to say</option>
                </select>
              </label>
              <label>
                Height <span className="optional">(optional)</span>
                <div className="onboarding-unit-input">
                <input name="height" type="number" min="30" max="260" step="0.1" inputMode="decimal" defaultValue={patientProfile?.height_cm ?? ''} placeholder="Height" />
                  <span>cm</span>
                </div>
              </label>
              <label>
                Weight <span className="optional">(optional)</span>
                <div className="onboarding-unit-input">
                <input name="weight" type="number" min="1" max="500" step="0.1" inputMode="decimal" defaultValue={patientProfile?.weight_kg ?? ''} placeholder="Weight" />
                  <span>kg</span>
                </div>
              </label>
            </div>
          </>}

          {!isDoctor && <p className="onboarding-preview-note">Your profile is saved to your Supabase account. Basic profile details are also used to skip repeated demographic questions in the clinical interview.</p>}
          {notice && <p className="onboarding-notice" role="status">{notice}</p>}
          <div className="onboarding-actions">
            <a href={patientProfile ? '/dashboard' : `/signup?role=${role}`}>{patientProfile ? 'Cancel' : 'Back'}</a>
            <button type="submit" disabled={isLoading || isSaving || !authUser}>{isSaving ? 'Saving...' : isDoctor ? 'Finish setup' : patientProfile ? 'Save changes' : 'Continue'}</button>
          </div>
        </form>
      </section>
    </div>
  </main></LocalizedTree>
}
