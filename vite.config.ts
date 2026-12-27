import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { localStudioPlugin } from './vite-plugin-local-studio.ts'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Локальная студия Мастера работает только в `npm run dev`:
  // в build и preview (mode === 'production') плагин не подключается.
  const isLocalDev = command === 'serve' && mode !== 'production'

  return {
    // Cloudflare Pages раздаёт сайт из корня домена: все пути к /campaigns/...
    // и ассетам должны строиться от '/'.
    base: '/',
    plugins: [react(), tailwindcss(), ...(isLocalDev ? [localStudioPlugin()] : [])],
  }
})
