import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import clinicalProxy from '../api/clinical.js'

const originalFetch = globalThis.fetch
const envNames = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'CLINICAL_API_BASE_URL',
  'CLINICAL_API_KEY'
]
const originalEnv = Object.fromEntries(envNames.map(name => [name, process.env[name]]))

function configureEnvironment() {
  process.env.VITE_SUPABASE_URL = 'https://supabase.example'
  process.env.VITE_SUPABASE_ANON_KEY = 'test-anon-key'
  process.env.CLINICAL_API_BASE_URL = 'https://clinical.example'
  process.env.CLINICAL_API_KEY = 'test-clinical-key'
}

afterEach(() => {
  globalThis.fetch = originalFetch
  for (const name of envNames) {
    if (originalEnv[name] === undefined) delete process.env[name]
    else process.env[name] = originalEnv[name]
  }
})

test('requires a valid Supabase access token before proxying', async () => {
  configureEnvironment()
  let fetchCalls = 0
  globalThis.fetch = async () => {
    fetchCalls += 1
    throw new Error('Fetch must not be called without a token.')
  }

  const response = await clinicalProxy.fetch(new Request(
    'https://homeo-clini-q.vercel.app/api/clinical?path=sessions',
    { method: 'POST', body: '{}' }
  ))

  assert.equal(response.status, 401)
  assert.equal(fetchCalls, 0)
})

test('forwards an authenticated interview request with only the server API key', async () => {
  configureEnvironment()
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), headers: new Headers(init.headers), body: init.body })
    if (String(input).endsWith('/auth/v1/user')) {
      return Response.json({ id: 'patient-1' })
    }
    return Response.json({ session_id: 'session-1', status: 'active' }, { status: 201 })
  }

  const response = await clinicalProxy.fetch(new Request(
    'https://homeo-clini-q.vercel.app/api/clinical?path=sessions',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-access-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ homeopathic_mode: true })
    }
  ))

  assert.equal(response.status, 201)
  assert.deepEqual(await response.json(), { session_id: 'session-1', status: 'active' })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, 'https://supabase.example/auth/v1/user')
  assert.equal(calls[0].headers.get('authorization'), 'Bearer test-access-token')
  assert.equal(calls[1].url, 'https://clinical.example/api/v1/sessions')
  assert.equal(calls[1].headers.get('x-api-key'), 'test-clinical-key')
  assert.equal(calls[1].headers.has('authorization'), false)
  assert.deepEqual(JSON.parse(Buffer.from(calls[1].body).toString()), { homeopathic_mode: true })
})

test('proxies an authenticated health check to the clinical service root', async () => {
  configureEnvironment()
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), headers: new Headers(init.headers) })
    if (String(input).endsWith('/auth/v1/user')) return Response.json({ id: 'patient-1' })
    return Response.json({ status: 'ok' })
  }

  const response = await clinicalProxy.fetch(new Request(
    'https://homeo-clini-q.vercel.app/api/clinical?path=health',
    { headers: { Authorization: 'Bearer test-access-token' } }
  ))

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok' })
  assert.equal(calls[1].url, 'https://clinical.example/health')
  assert.equal(calls[1].headers.get('x-api-key'), 'test-clinical-key')
})

test('proxies response and session deletion routes', async () => {
  configureEnvironment()
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input)
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'patient-1' })
    calls.push({ url, method: init.method })
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    return Response.json({ status: 'active', question: { text: 'Any other symptoms?' } })
  }

  const sessionId = 'c0d8cafd-19cf-4e88-9f22-a79063943d13'
  const headers = { Authorization: 'Bearer test-access-token' }
  const response = await clinicalProxy.fetch(new Request(
    `https://homeo-clini-q.vercel.app/api/clinical?path=sessions%2F${sessionId}%2Fresponses`,
    {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_response: 'No' })
    }
  ))
  const deletion = await clinicalProxy.fetch(new Request(
    `https://homeo-clini-q.vercel.app/api/clinical?path=sessions%2F${sessionId}`,
    { method: 'DELETE', headers }
  ))

  assert.equal(response.status, 200)
  assert.equal(deletion.status, 204)
  assert.deepEqual(calls, [
    { url: `https://clinical.example/api/v1/sessions/${sessionId}/responses`, method: 'POST' },
    { url: `https://clinical.example/api/v1/sessions/${sessionId}`, method: 'DELETE' }
  ])
})

test('rejects unsupported routes before making upstream requests', async () => {
  configureEnvironment()
  let fetchCalls = 0
  globalThis.fetch = async () => {
    fetchCalls += 1
    return Response.json({ id: 'patient-1' })
  }

  const response = await clinicalProxy.fetch(new Request(
    'https://homeo-clini-q.vercel.app/api/clinical?path=sessions/not-a-session/responses',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer test-access-token' },
      body: '{}'
    }
  ))

  assert.equal(response.status, 404)
  assert.equal(fetchCalls, 0)
})
