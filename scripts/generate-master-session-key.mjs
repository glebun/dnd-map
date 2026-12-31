import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const serverModule = new URL('../server/.env.master-session-key.mjs', import.meta.url)
const key = randomBytes(32).toString('hex')

await writeFile(serverModule, `export default ${JSON.stringify(key)}\n`, { mode: 0o600 })
