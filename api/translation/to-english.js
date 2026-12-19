const translatorUrl = 'https://language-translator-bice-two.vercel.app/api/translate'

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8'
    }
  })
}

export const config = { runtime: 'edge' }

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' })
  }

  let payload
  try {
    payload = await request.json()
  } catch {
    return jsonResponse(400, { error: 'Request body must be valid JSON.' })
  }

  if (
    !payload
    || typeof payload.text !== 'string'
    || !payload.text.trim()
    || typeof payload.source_language !== 'string'
    || !payload.source_language.trim()
  ) {
    return jsonResponse(400, { error: 'Provide non-empty text and a source language.' })
  }

  try {
    const response = await fetch(translatorUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload.text,
        source_language: payload.source_language
      })
    })
    return new Response(response.body, {
      status: response.status,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8'
      }
    })
  } catch (error) {
    console.error('Hosted Indic-to-English translation request failed.', error.name)
    return jsonResponse(502, { error: 'The translation service is temporarily unavailable.' })
  }
}
