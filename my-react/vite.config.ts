import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server:{
    fs: {
      allow: [
        searchForWorkspaceRoot(fileURLToPath(new URL('.', import.meta.url))),
        fileURLToPath(new URL('../content/drafts/framework-pages/', import.meta.url)),
      ],
    },
    proxy:{
      '/api': { target: 'http://127.0.0.1:7001', changeOrigin: true },
    }
  }
})
