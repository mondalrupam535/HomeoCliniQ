import { useEffect } from 'react'

const supportEmail = 'mondalrupam535@gmail.com'

export default function PrivacyPolicyPage() {
  useEffect(() => {
    document.title = 'HomeoCliniQ | Privacy Policy'
  }, [])

  return (
    <main className="privacy-page">
      <header className="privacy-header">
        <a className="privacy-brand" href="/">HomeoCliniQ</a>
        <a href="/">Back to Home</a>
      </header>

      <article className="privacy-content">
        <p className="privacy-eyebrow">Privacy</p>
        <h1>Privacy Policy</h1>
        <p className="privacy-updated">Last updated: December 18, 2026</p>

        <p>
          HomeoCliniQ helps patients organize profile information, consultation conversations, and
          health files. This notice describes the data handling in the current application.
        </p>

        <h2>Information the app handles</h2>
        <p>
          When you create an account or use the app, it may handle your email address and
          authentication data, profile details you provide (such as your name, age, gender, height,
          weight, doctor identifier, and profile photo), consultation conversation content, and
          files and related details that you add to your gallery.
        </p>

        <h2>Storage and service providers</h2>
        <p>
          Supabase provides account authentication, database storage for patient profiles and
          conversations, and private file storage for gallery items and profile photos. The app uses
          account-scoped access policies and temporary links when retrieving private files.
        </p>
        <p>
          If you choose to connect Google Drive, HomeoCliniQ requests the Google Drive
          <code>drive.file</code> permission. It uses this access for the app’s Drive gallery,
          including creating its folder and listing, uploading, viewing, or deleting files there.
          Drive files are not sent to the clinical API. To keep the connection across page
          refreshes, the access token is temporarily stored in this browser tab's session storage
          until it expires or you disconnect or sign out. It is not stored on HomeoCliniQ servers.
        </p>

        <h2>How information is used and shared</h2>
        <p>
          Information is used to provide the account, profile, conversation, and gallery features
          you request. Supabase and Google process information as needed to provide their services.
          HomeoCliniQ does not sell Google user data, use it for advertising, or use it to train
          generalized AI or machine-learning models.
        </p>
        <p>
          The clinical interview and translation APIs are not currently hosted for the production
          website, so those features may not be available online. This notice must be updated before
          those services are enabled for production users.
        </p>

        <h2>Retention and deletion</h2>
        <p>
          Account and profile information, conversations, and gallery records are retained to
          provide the service. You can remove individual gallery files through the app. There is no
          self-service account deletion feature at this time. To request deletion of account data,
          email <a href={`mailto:${supportEmail}`}>{supportEmail}</a>. The operator will respond to
          the request and delete data the service controls, subject to applicable legal and
          operational requirements.
        </p>

        <h2>Your Google Drive access</h2>
        <p>
          You can disconnect Drive in HomeoCliniQ to end its current in-app session. To revoke the
          app’s Google authorization, manage third-party access in your Google Account. Files saved
          in your Drive remain subject to your Google Account settings.
        </p>

        <h2>Contact</h2>
        <p>
          For privacy questions or deletion requests, contact{' '}
          <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
        </p>
      </article>
    </main>
  )
}
