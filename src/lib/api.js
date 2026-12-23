import { authClient } from './auth'

const baseUrl = import.meta.env.VITE_NEON_API_URL

export async function apiRequest(path, { method = 'GET', body, formData, rawBody, extraHeaders = {}, auth = true } = {}) {
  if (!baseUrl) throw new Error('Neon API is not configured yet.')
  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (rawBody !== undefined) headers['content-type'] = 'application/octet-stream'
  Object.assign(headers, extraHeaders)
  if (auth) {
    const result = await authClient.getSession()
    const token = result.data?.session?.token
    if (!token && auth !== 'optional') throw new Error('Please sign in to continue.')
    if (token) headers.authorization = `Bearer ${token}`
  }
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers,
    body: formData ?? (rawBody ?? (body === undefined ? undefined : JSON.stringify(body))),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`)
  return data
}
