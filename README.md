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

The language selector uses the English-to-Indic translation service hosted at
`https://english-to-indic-translator.vercel.app`. Requests are sent through a
same-origin translation proxy so the browser does not need cross-origin access
to that service. Local development uses the same hosted translator; IndicTrans2
does not need to be installed or started for language translation.
