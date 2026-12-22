import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** Kun i den færdige udgave: Vites udviklingsserver bruger selv inline-scripts. */
const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'none'",
          "script-src 'self' 'wasm-unsafe-eval'",
          "worker-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "font-src 'self'",
          "img-src 'self' blob: data:",
          "manifest-src 'self'",
          "connect-src 'self' https://api.pwnedpasswords.com",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; '),
      },
    },
  ],
})

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    csp(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Nøgleskab',
        short_name: 'Nøgleskab',
        description: 'KeePass-kompatibel adgangskodeboks',
        lang: 'da',
        display: 'standalone',
        start_url: '/',
        background_color: '#14302a',
        theme_color: '#14302a',
        categories: ['utilities', 'security'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    // kdbxweb kender Nodes crypto og xmldom, men bruger browserens egne når de findes
    alias:
      mode === 'test'
        ? ({} as Record<string, string>)
        : { crypto: here('./src/core/empty.ts'), '@xmldom/xmldom': here('./src/core/empty.ts') },
  },
  worker: { format: 'es' },
  build: { target: 'es2023', assetsInlineLimit: 0, sourcemap: false, chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
}))
