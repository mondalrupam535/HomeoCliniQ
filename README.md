# HomeoCliniQ

## Clinical interview API

The patient chat calls `/api/v1/sessions` through a Vercel server function. The
function verifies the signed-in Supabase session and forwards interview requests
to the configured clinical API. The Render API key stays in server-side
environment variables and must not use a `VITE_` prefix.

Configure these Vercel environment variables for Production and Preview:

- `CLINICAL_API_BASE_URL`: the clinical API origin, for example
  `https://homeocliniq-chat-api-test.onrender.com`
- `CLINICAL_API_KEY`: the API key configured on the Render service
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: the existing Supabase
  project settings, also used to verify signed-in sessions at the API proxy

The local `npm run dev` workflow continues to use the local clinical API.

## Language translation

The language selector and patient chat use hosted English-to-Indic and
Indic-to-English translators through same-origin proxy endpoints. Patient chat
messages are sent to the clinical interview service in English, and assistant
replies are translated into the selected language before display. Original
patient messages are kept in chat history; assistant messages are stored in
English. Local development uses the hosted translation services, so IndicTrans2
does not need to be installed or started.
