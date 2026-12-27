import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

function gitCommitHash(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'unbekannt'
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __COMMIT_HASH__: JSON.stringify(process.env.VITE_COMMIT_HASH ?? gitCommitHash()),
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: {
        config: false,
        preset: 'minimal-2023',
      },
      manifest: {
        name: 'Einkaufszettel3000',
        short_name: 'Einkauf3000',
        description: 'Einkaufszettel - Mobile-first, local-first shopping list PWA',
        start_url: './',
        display: 'standalone',
        theme_color: '#000000',
        background_color: '#ffffff',
        orientation: 'portrait',
        icons: [
          {
            src: '/logo192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/logo512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
  ],
  base: './',
  test: {
    globals: true,
    environment: 'jsdom',
    // Playwright tests live in test/ and are not run by Vitest.
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
