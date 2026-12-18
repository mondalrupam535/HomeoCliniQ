const googleDriveClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
const googleDriveScope = 'https://www.googleapis.com/auth/drive.file'
const driveApiUrl = 'https://www.googleapis.com/drive/v3'
const driveUploadApiUrl = 'https://www.googleapis.com/upload/drive/v3'
const patientPropertyKey = 'homeocliniq_patient'

let googleIdentityScriptPromise

export const isGoogleDriveConfigured = Boolean(googleDriveClientId)

export function loadGoogleIdentityServices() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Drive can only be connected in a browser.'))
  }
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (googleIdentityScriptPromise) return googleIdentityScriptPromise

  googleIdentityScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.google?.accounts?.oauth2) resolve()
      else reject(new Error('Google Identity Services did not load correctly.'))
    }
    script.onerror = () => {
      googleIdentityScriptPromise = null
      reject(new Error('Could not load Google Identity Services. Check your connection and try again.'))
    }
    document.head.appendChild(script)
  })

  return googleIdentityScriptPromise
}

export function requestGoogleDriveAccessToken() {
  if (!googleDriveClientId) {
    return Promise.reject(new Error('Google Drive is not configured. Add VITE_GOOGLE_CLIENT_ID to .env.local.'))
  }

  const googleOAuth = window.google?.accounts?.oauth2
  if (!googleOAuth) {
    return Promise.reject(new Error('Google Drive is still loading. Please try again in a moment.'))
  }

  return new Promise((resolve, reject) => {
    const tokenClient = googleOAuth.initTokenClient({
      client_id: googleDriveClientId,
      scope: googleDriveScope,
      prompt: 'select_account',
      callback: response => {
        if (response.error) {
          reject(new Error(response.error_description || `Google authorization failed: ${response.error}`))
        } else if (!response.access_token) {
          reject(new Error('Google did not return a Drive access token.'))
        } else {
          resolve({
            accessToken: response.access_token,
            expiresIn: Number(response.expires_in) || 3600
          })
        }
      },
      error_callback: error => {
        reject(new Error(error.message || 'The Google authorization window could not be opened.'))
      }
    })

    tokenClient.requestAccessToken({ prompt: 'select_account' })
  })
}

async function readDriveResponse(response, action) {
  const responseText = await response.text()
  let result = null
  if (responseText) {
    try {
      result = JSON.parse(responseText)
    } catch {
      if (response.ok) throw new Error(`Google Drive returned an invalid response while ${action}.`)
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Google Drive access expired or was revoked. Reconnect your Google Drive and try again.')
    }
    const message = result?.error?.message || `Google Drive returned HTTP ${response.status} while ${action}.`
    throw new Error(message)
  }
  return result
}

async function driveJsonRequest(url, accessToken, options, action) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...options?.headers
      }
    })
  } catch (error) {
    throw new Error(`Could not reach Google Drive while ${action}: ${error.message}`)
  }
  return readDriveResponse(response, action)
}

export async function getOrCreateGoogleDriveFolder(accessToken) {
  const query = "name = 'HomeoCliniQ' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false"
  const searchParams = new URLSearchParams({
    q: query,
    pageSize: '100',
    fields: 'files(id,name)'
  })
  const searchResult = await driveJsonRequest(
    `${driveApiUrl}/files?${searchParams}`,
    accessToken,
    { method: 'GET' },
    'finding your HomeoCliniQ folder'
  )

  if (searchResult.files?.[0]?.id) return searchResult.files[0].id

  const folder = await driveJsonRequest(
    `${driveApiUrl}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'HomeoCliniQ',
        mimeType: 'application/vnd.google-apps.folder'
      })
    },
    'creating your HomeoCliniQ folder'
  )
  if (!folder?.id) throw new Error('Google Drive did not return the new folder ID.')
  return folder.id
}

export async function listGoogleDriveFiles(accessToken, folderId, patientId) {
  const files = []
  let pageToken = ''

  do {
    const searchParams = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false and appProperties has { key='${patientPropertyKey}' and value='${patientId}' }`,
      pageSize: '100',
      orderBy: 'createdTime desc',
      fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,appProperties)'
    })
    if (pageToken) searchParams.set('pageToken', pageToken)
    const result = await driveJsonRequest(
      `${driveApiUrl}/files?${searchParams}`,
      accessToken,
      { method: 'GET' },
      'loading your gallery'
    )
    files.push(...(result.files || []))
    pageToken = result.nextPageToken || ''
  } while (pageToken)

  return files
}

export async function uploadGoogleDriveFile(accessToken, folderId, file, patientId, appProperties = {}) {
  const mimeType = file.type || 'application/octet-stream'
  let sessionResponse
  try {
    sessionResponse = await fetch(`${driveUploadApiUrl}/files?uploadType=resumable&fields=id,name,mimeType,size,createdTime,appProperties`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size)
      },
      body: JSON.stringify({
        name: file.name,
        mimeType,
        parents: [folderId],
        appProperties: { ...appProperties, [patientPropertyKey]: patientId }
      })
    })
  } catch (error) {
    throw new Error(`Could not start the Google Drive upload: ${error.message}`)
  }

  await readDriveResponse(sessionResponse, `starting the upload for ${file.name}`)
  const uploadUrl = sessionResponse.headers.get('Location')
  if (!uploadUrl) throw new Error(`Google Drive did not return an upload URL for ${file.name}.`)

  let uploadResponse
  try {
    uploadResponse = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: file
    })
  } catch (error) {
    throw new Error(`Could not upload ${file.name} to Google Drive: ${error.message}`)
  }

  const uploadedFile = await readDriveResponse(uploadResponse, `uploading ${file.name}`)
  if (!uploadedFile?.id) throw new Error(`Google Drive did not confirm the upload for ${file.name}.`)
  return uploadedFile
}

export async function downloadGoogleDriveFile(accessToken, fileId) {
  let response
  try {
    response = await fetch(`${driveApiUrl}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
  } catch (error) {
    throw new Error(`Could not download this file from Google Drive: ${error.message}`)
  }

  if (!response.ok) {
    await readDriveResponse(response, 'downloading this file')
  }
  return response.blob()
}

export async function deleteGoogleDriveFile(accessToken, fileId) {
  let response
  try {
    response = await fetch(`${driveApiUrl}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` }
    })
  } catch (error) {
    throw new Error(`Could not reach Google Drive while deleting this file: ${error.message}`)
  }

  if (!response.ok) await readDriveResponse(response, 'deleting this file')
}
