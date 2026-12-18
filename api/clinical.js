function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      ...headers
    }
  })
}

function isAllowedRoute(path, method) {
  if (path === 'health') return method === 'GET'
  if (path === 'sessions') return method === 'POST'

  const sessionRoute = path.match(/^sessions\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/(responses|summary))?$/i)
  if (!sessionRoute) return false

  const subroute = sessionRoute[2]
  if (!subroute) return method === 'GET' || method === 'DELETE'
  if (subroute === 'responses') return method === 'POST'
  return method === 'GET'
}

async function verifySupabaseSession(request, supabaseUrl, anonKey) {
  const authorization = request.headers.get('authorization') || ''
  const token = authorization.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return { valid: false }

  let response
  try {
    response = await fetch(new URL('/auth/v1/user', supabaseUrl), {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(10000)
    })
  } catch (error) {
    console.error('Could not verify the Supabase session.', error.name)
    return { valid: null }
  }

  if (response.status === 401 || response.status === 403) return { valid: false }
  if (!response.ok) return { valid: null }

  let user
  try {
    user = await response.json()
  } catch (error) {
    console.error('Supabase returned an invalid session response.', error.name)
    return { valid: null }
  }
  return { valid: typeof user?.id === 'string' && user.id.length > 0 }
}

export default {
  async fetch(request) {
    const method = request.method.toUpperCase()
    const url = new URL(request.url)
    const path = (url.searchParams.get('path') || url.pathname.replace(/^\/api\/v1\/?/, ''))
      .replace(/^\/+|\/+$/g, '')

    if (!isAllowedRoute(path, method)) {
      return jsonResponse(404, { detail: 'Clinical interview endpoint not found.' })
    }

    const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim()
    const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim()
    const apiBase = process.env.CLINICAL_API_BASE_URL?.trim()
    const apiKey = process.env.CLINICAL_API_KEY?.trim()
    if (!supabaseUrl || !supabaseAnonKey || !apiBase || !apiKey) {
      return jsonResponse(503, { detail: 'The clinical interview service is not configured.' })
    }

    let supabaseEndpoint
    let clinicalOrigin
    try {
      supabaseEndpoint = new URL(supabaseUrl)
      clinicalOrigin = new URL(apiBase)
    } catch {
      return jsonResponse(503, { detail: 'The clinical interview service is not configured correctly.' })
    }
    if (
      supabaseEndpoint.protocol !== 'https:'
      || clinicalOrigin.protocol !== 'https:'
      || supabaseEndpoint.username
      || supabaseEndpoint.password
      || clinicalOrigin.username
      || clinicalOrigin.password
    ) {
      return jsonResponse(503, { detail: 'The clinical interview service is not configured correctly.' })
    }

    const authentication = await verifySupabaseSession(request, supabaseEndpoint, supabaseAnonKey)
    if (authentication.valid === null) {
      return jsonResponse(503, { detail: 'Could not verify your sign-in. Please try again.' })
    }
    if (!authentication.valid) {
      return jsonResponse(401, { detail: 'Please sign in again to continue the interview.' })
    }

    const headers = new Headers({ 'X-API-Key': apiKey })
    const contentType = request.headers.get('content-type')
    if (contentType) headers.set('Content-Type', contentType)

    let body
    if (method === 'POST') {
      body = await request.arrayBuffer()
      if (body.byteLength > 65536) {
        return jsonResponse(413, { detail: 'The interview request is too large.' })
      }
    }

    let response
    try {
      const upstreamPath = path === 'health' ? '/health' : `/api/v1/${path}`
      response = await fetch(new URL(upstreamPath, clinicalOrigin.origin), {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(150000)
      })
    } catch (error) {
      const timedOut = error.name === 'TimeoutError'
      console.error('Clinical interview request failed.', error.name)
      return jsonResponse(
        timedOut ? 504 : 502,
        { detail: timedOut
          ? 'The clinical interview service took too long to respond. Please try again.'
          : 'The clinical interview service is temporarily unavailable.' }
      )
    }

    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' })
    const upstreamContentType = response.headers.get('content-type')
    if (upstreamContentType) responseHeaders.set('Content-Type', upstreamContentType)
    return new Response(response.body, {
      status: response.status,
      headers: responseHeaders
    })
  }
}
