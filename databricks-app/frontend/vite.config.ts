import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` proxies /api and /health to the FastAPI backend on :8000.
// `npm run dev:mock` (VITE_USE_MOCKS=true) needs no backend at all.
// In Databricks the same FastAPI process serves the built dist/.
const backend = process.env.VITE_API_BASE_URL || 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_SHA__: JSON.stringify((process.env.GITHUB_SHA || '').slice(0, 7) || 'dev'),
  },
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 3000,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/health': { target: backend, changeOrigin: true },
    },
  },
})
