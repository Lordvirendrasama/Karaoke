import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { ytdlpPlugin } from './server/ytdlpMiddleware.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), ytdlpPlugin()],
})
