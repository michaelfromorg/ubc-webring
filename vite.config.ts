/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parseWebsitesCsv } from './src/lib/websites-csv.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Compiles websites.csv into a module at build time, so an invalid row fails
// `vite build` (and the dev server overlay) instead of reaching the page.
function websitesCsv(): Plugin {
  return {
    name: 'websites-csv',
    transform(code, id) {
      if (!id.endsWith('/websites.csv')) return null
      return {
        code: `export default ${JSON.stringify(parseWebsitesCsv(code))};`,
        map: null,
      }
    },
  }
}

export default defineConfig({
  base: '/',
  plugins: [websitesCsv(), react()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
})
