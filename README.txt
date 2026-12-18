Run:
  npm install
  npm run dev

Photos: Unsplash links are at the top of src/App.jsx (needs internet). Replace with /photos/name.jpg if you like.
Supabase setup:
  1. Copy .env.example to .env.local and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
  2. Run supabase/migrations/20261218000000_patient_data.sql in the Supabase SQL Editor.
  3. Run supabase/migrations/20261218000100_profile_avatars.sql to enable private profile-photo storage.
  4. Configure the Supabase Auth site URL and redirect URLs for your local and deployed app.
  5. Email/password signup, sign-in, and password recovery use Supabase Auth. Email confirmation
     is disabled in the Supabase project per request, so new signups do not receive a verification
     email and go directly to profile setup. This does not verify ownership of the email address.
  6. To view the dashboard without signing in, use /dashboard?preview=1. This is a read-only
     sample view and does not load or save patient data.
  7. Supabase's default email sender only delivers to project team addresses and is heavily
     rate-limited. Password-recovery emails still need delivery. For Resend, verify a sending domain
     and create an API key, then enable custom SMTP in Authentication > Emails > SMTP Settings with
     host smtp.resend.com, port 465, username resend, and the API key as the password. Use a sender
     address on the verified domain. Store these credentials in Supabase, never in the frontend.

Google Drive gallery setup:
  1. In Google Cloud Console, create or select a project and enable the Google Drive API.
  2. Configure the OAuth consent screen and create an OAuth client ID for a web application.
  3. Add each app origin to the OAuth client's authorized JavaScript origins. For the local preview,
     add http://localhost:5174. Add your Vercel domain after deployment.
  4. Set VITE_GOOGLE_CLIENT_ID in .env.local and restart the frontend.
  5. Add test users while the consent screen is in testing, or complete Google's verification before
     making Drive access available to the public.

Patients continue signing in to HomeoCliniQ with Supabase, then connect Google Drive from the
health gallery. The app requests the narrow drive.file permission and uploads new gallery files
to a HomeoCliniQ folder in that patient's Drive. The Google access token is kept in memory only,
so patients reconnect Drive after a page reload or when the token expires. Existing Supabase
gallery files remain in Supabase. Chat history and profile data continue to use Supabase.

The browser app uses only the Supabase anon/publishable key; row-level security and private
storage policies restrict patient data to its owner. Never put a service-role key in Vite env.
Do not use this preview for real patient data until the applicable health-data/privacy
requirements and Supabase plan have been reviewed.
Languages: add a block per code in src/content.js and src/more.js
