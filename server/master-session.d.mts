export function activeSession(cookies: string, secret: string | undefined): Promise<boolean>

export function masterSession(options: {
  method: string | undefined
  headers: Headers
  readBody: () => Promise<unknown>
  secure?: boolean
  env: Record<string, string | undefined>
}): Promise<Response>

export function readMasterBody(chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>): Promise<unknown>
