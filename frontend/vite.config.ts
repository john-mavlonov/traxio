import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://localhost:8080', changeOrigin: true },
      '/postback': { target: 'http://localhost:8080', changeOrigin: true },
      '/t': { target: 'http://localhost:8080', changeOrigin: true },
      '/click': { target: 'http://localhost:8080', changeOrigin: true },
      '/lp-click': { target: 'http://localhost:8080', changeOrigin: true },
      '/lp-assets': { target: 'http://localhost:8080', changeOrigin: true },
      '/health': { target: 'http://localhost:8080', changeOrigin: true },
    },
  },
})
