import { masterSession, readMasterBody } from '../../server/master-session.mjs'
import sessionKey from '../../server/.env.master-session-key.mjs'

export function onRequest({ request, env }) {
  return masterSession({
    method: request.method,
    headers: request.headers,
    readBody: () => readMasterBody(request.body ?? []),
    secure: new URL(request.url).protocol === 'https:',
    env: { MASTER_PASSWORD: env.MASTER_PASSWORD, MASTER_SESSION_SECRET: sessionKey },
  })
}
