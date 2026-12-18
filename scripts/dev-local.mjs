import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const indicTransRoot = process.env.INDICTRANS_ROOT
  || join(homedir(), 'Desktop', 'text-conversion', 'IndicTrans2')
const python = process.env.INDICTRANS_PYTHON || (process.platform === 'win32'
  ? join(indicTransRoot, 'huggingface_interface', '.venv', 'Scripts', 'python.exe')
  : join(indicTransRoot, 'huggingface_interface', '.venv', 'bin', 'python'))
const clinicalApiRoot = resolve(process.env.CLINICAL_API_ROOT
  || join(homedir(), 'Desktop', 'proj - Copy - Copy'))
const clinicalApiPython = process.env.CLINICAL_API_PYTHON || (process.platform === 'win32'
  ? join(clinicalApiRoot, '.venv', 'Scripts', 'python.exe')
  : join(clinicalApiRoot, '.venv', 'bin', 'python'))
const translationApiScript = join(projectRoot, 'server', 'translation_api.py')
const clinicalApiScript = join(clinicalApiRoot, 'clinical_api.py')
const viteScript = join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js')

if (!existsSync(python)) {
  throw new Error(`Python environment not found at ${python}. Set INDICTRANS_PYTHON to the local IndicTrans2 Python executable.`)
}
if (!existsSync(clinicalApiPython)) {
  throw new Error(`Clinical API Python environment not found at ${clinicalApiPython}. Set CLINICAL_API_PYTHON or CLINICAL_API_ROOT to its local environment.`)
}
if (!existsSync(translationApiScript) || !existsSync(clinicalApiScript) || !existsSync(viteScript)) {
  throw new Error('A local API entry point or Vite entry point is missing. Check the configured API directories and project dependencies.')
}

const translationApi = spawn(python, [translationApiScript], {
  cwd: projectRoot,
  env: { ...process.env, INDICTRANS_ROOT: indicTransRoot },
  stdio: 'inherit'
})
let clinicalApi = null
let vite = null
let stopping = false

function monitorChild(child, name) {
  child.on('error', error => {
    console.error(`Could not start ${name}.`, error)
    stopChildren()
    process.exitCode = 1
  })
  child.on('exit', (code, signal) => {
    if (stopping) return
    console.error(`${name} stopped unexpectedly (${signal || `exit code ${code}`}).`)
    stopChildren()
    process.exitCode = code || 1
  })
}

function stopChildren() {
  if (stopping) return
  stopping = true
  translationApi.kill()
  clinicalApi?.kill()
  vite?.kill()
}

process.on('SIGINT', stopChildren)
process.on('SIGTERM', stopChildren)

monitorChild(translationApi, 'The local translation API')

async function clinicalApiIsHealthy() {
  try {
    const response = await fetch('http://127.0.0.1:8000/health', {
      signal: AbortSignal.timeout(1500)
    })
    if (!response.ok) return false
    const result = await response.json()
    return result.status === 'ok'
  } catch (error) {
    if (
      error.name === 'TimeoutError'
      || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'].includes(error.cause?.code)
    ) {
      return false
    }
    throw error
  }
}

async function waitForClinicalApi() {
  const deadline = Date.now() + 120000
  while (!stopping && Date.now() < deadline) {
    if (await clinicalApiIsHealthy()) return
    await new Promise(resolveDelay => setTimeout(resolveDelay, 500))
  }
  if (!stopping) {
    throw new Error('The clinical API did not become ready at http://127.0.0.1:8000/health within 120 seconds.')
  }
}

async function warmClinicalModel() {
  const headers = { 'Content-Type': 'application/json' }
  if (process.env.CLINICAL_API_KEY) {
    headers['X-API-Key'] = process.env.CLINICAL_API_KEY
  }

  const response = await fetch('http://127.0.0.1:8000/api/v1/sessions', {
    method: 'POST',
    headers,
    body: JSON.stringify({ homeopathic_mode: true }),
    signal: AbortSignal.timeout(125000)
  })
  const body = await response.text()
  let result
  try {
    result = body ? JSON.parse(body) : null
  } catch {
    throw new Error('The clinical API returned invalid JSON while warming the interview model.')
  }
  if (!response.ok) {
    throw new Error(result?.detail || `The clinical API model warm-up failed (HTTP ${response.status}).`)
  }
  if (typeof result?.session_id !== 'string' || !result.session_id) {
    throw new Error('The clinical API did not return a session ID during model warm-up.')
  }

  const deleteResponse = await fetch(
    `http://127.0.0.1:8000/api/v1/sessions/${encodeURIComponent(result.session_id)}`,
    {
      method: 'DELETE',
      headers: process.env.CLINICAL_API_KEY
        ? { 'X-API-Key': process.env.CLINICAL_API_KEY }
        : {},
      signal: AbortSignal.timeout(10000)
    }
  )
  if (!deleteResponse.ok && deleteResponse.status !== 404) {
    throw new Error(`The temporary model warm-up session could not be removed (HTTP ${deleteResponse.status}).`)
  }
  console.log('Clinical interview model loaded and ready.')
}

async function startDevelopmentServers() {
  const existingClinicalApi = await clinicalApiIsHealthy()
  if (stopping) return
  if (existingClinicalApi) {
    console.log('Using the clinical API already running at http://127.0.0.1:8000')
  } else {
    clinicalApi = spawn(
      clinicalApiPython,
      ['-m', 'uvicorn', 'clinical_api:app', '--host', '127.0.0.1', '--port', '8000'],
      {
        cwd: clinicalApiRoot,
        env: process.env,
        stdio: 'inherit'
      }
    )
    monitorChild(clinicalApi, 'The local clinical API')
    console.log(`Starting the clinical API from ${clinicalApiRoot}`)
  }

  await waitForClinicalApi()
  if (stopping) return
  await warmClinicalModel()
  if (stopping) return

  vite = spawn(process.execPath, [viteScript, '--host', '127.0.0.1', '--port', '5174', '--strictPort'], {
    cwd: projectRoot,
    stdio: 'inherit'
  })
  monitorChild(vite, 'Vite')
}

startDevelopmentServers().catch(error => {
  console.error('Could not start the local development services.', error)
  stopChildren()
  process.exitCode = 1
})
