const cookieName = 'my_journey_master'
const sessionSeconds = 8 * 60 * 60
const encoder = new TextEncoder()

async function signingKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

async function passwordsMatch(expected, submitted) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(expected))
  const candidate = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(submitted)))
  return new Uint8Array(digest).reduce((diff, byte, index) => diff | (byte ^ candidate[index]), 0) === 0
}

export async function activeSession(cookies, secret) {
  if (!secret || secret.length < 32) return false
  const value = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))
  const token = value?.slice(cookieName.length + 1)
  if (!token || !/^\d{10}\.[0-9a-f]{64}$/.test(token)) return false
  const [expires, signature] = token.split('.')
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return false
  const bytes = Uint8Array.from(signature.match(/../g), (pair) => Number.parseInt(pair, 16))
  return crypto.subtle.verify('HMAC', await signingKey(secret), bytes, encoder.encode(expires))
}

function json(body, status = 200, cookie) {
  const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
  if (cookie) headers['Set-Cookie'] = cookie
  return new Response(JSON.stringify(body), { status, headers })
}

export async function masterSession({ method, headers, readBody, secure, env }) {
  const password = env.MASTER_PASSWORD
  const secret = env.MASTER_SESSION_SECRET
  if (method === 'GET') {
    return json({ active: await activeSession(headers.get('Cookie') ?? '', secret) })
  }
  if (headers.get('Sec-Fetch-Site') === 'cross-site') return json({ active: false }, 403)
  const attributes = `Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
  if (method === 'DELETE') return json({ active: false }, 200, `${cookieName}=; Max-Age=0; ${attributes}`)
  if (method !== 'POST') return json({ active: false }, 405)
  if (!password || !secret || secret.length < 32) return json({ active: false }, 503)
  if (!headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return json({ active: false }, 415)

  let input
  try {
    input = await readBody()
  } catch {
    return json({ active: false }, 400)
  }
  if (typeof input?.password !== 'string' || input.password.length > 200) return json({ active: false }, 400)
  if (!await passwordsMatch(password, input.password)) return json({ active: false }, 401)

  const expires = String(Math.floor(Date.now() / 1000) + sessionSeconds)
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(expires)))
    .reduce((hex, byte) => hex + byte.toString(16).padStart(2, '0'), '')
  return json({ active: true }, 200, `${cookieName}=${expires}.${signature}; Max-Age=${sessionSeconds}; ${attributes}`)
}

export async function readMasterBody(chunks) {
  let total = 0
  const decoder = new TextDecoder()
  let input = ''
  for await (const chunk of chunks) {
    total += chunk.byteLength
    if (total > 2048) throw new Error('Request too large')
    input += decoder.decode(chunk, { stream: true })
  }
  return JSON.parse(input + decoder.decode())
}
