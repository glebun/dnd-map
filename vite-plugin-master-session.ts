import type { Connect, Plugin } from 'vite'
import { masterSession, readMasterBody } from './server/master-session.mjs'

export function masterSessionPlugin(env: Record<string, string>): Plugin {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/master-session') {
      next()
      return
    }

    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
    void masterSession({
      method: req.method,
      headers,
      readBody: () => readMasterBody(req.iterator({ destroyOnReturn: false })),
      secure: headers.get('X-Forwarded-Proto') === 'https' || headers.get('Origin')?.startsWith('https://'),
      env,
    }).then(async (response: Response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()))
      res.end(await response.text())
    }).catch(next)
  }

  return {
    name: 'master-session',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
