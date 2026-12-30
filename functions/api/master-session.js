import { masterSession, readMasterBody } from '../../server/master-session.mjs'

export function onRequest({ request, env }) {
  return masterSession({
    method: request.method,
    headers: request.headers,
    readBody: () => readMasterBody(request.body ?? []),
    secure: new URL(request.url).protocol === 'https:',
    env,
  })
}
