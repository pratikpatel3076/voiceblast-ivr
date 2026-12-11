import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the React app talks to the Express server through this
// proxy, so the code can use relative URLs (/api, /uploads, /voices) that
// also work in production, where Express serves the built app itself.
const backend = process.env.VITE_BACKEND_URL || 'http://localhost:5000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': backend,
      '/uploads': backend,
      '/voices': backend,
    },
  },
})
