import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// La API de datos (python -m futdata.api) escucha en 127.0.0.1:8000; API_PORT lo cambia.
export default defineConfig({
  // BASE_PATH=/halfline/ para GitHub Pages (scripts/deploy_pages.sh); en local, la raíz.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? '8000'}` },
  },
})
