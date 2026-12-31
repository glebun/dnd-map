import { randomBytes } from 'node:crypto'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { masterSessionPlugin } from './vite-plugin-master-session.ts'
import { localStudioPlugin } from './vite-plugin-local-studio.ts'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Локальная студия Мастера работает только в `npm run dev`:
  // в build и preview (mode === 'production') плагин не подключается.
  const isLocalDev = command === 'serve' && mode !== 'production'

  const { MASTER_PASSWORD } = loadEnv(mode, process.cwd(), 'MASTER_')
  const masterEnv = {
    MASTER_PASSWORD,
    MASTER_SESSION_SECRET: randomBytes(32).toString('hex'),
  }

  return {
    // Cloudflare Pages раздаёт сайт из корня домена: все пути к /campaigns/...
    // и ассетам должны строиться от '/'.
    base: '/',
    plugins: [react(), tailwindcss(), masterSessionPlugin(masterEnv), ...(isLocalDev ? [localStudioPlugin(masterEnv)] : [])],
  }
})
