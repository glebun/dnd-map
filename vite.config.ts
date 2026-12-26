import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Cloudflare Pages раздаёт сайт из корня домена: все пути к /campaigns/...
  // и ассетам должны строиться от '/'.
  base: '/',
  plugins: [react(), tailwindcss()],
})
