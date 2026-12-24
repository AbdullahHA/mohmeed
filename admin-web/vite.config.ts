import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/mohmeed/' : './',
  plugins: [react(), tailwindcss()],
  // go/ holds the small pages that links shared from the app open.
  build: { rollupOptions: { input: ['index.html', 'go/index.html', 'go/trip.html'] } },
})
