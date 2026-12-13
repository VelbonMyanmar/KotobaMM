import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const basePath = process.env.VITE_BASE_PATH || '/';
const outDir = process.env.VITE_OUT_DIR || 'dist';

export default defineConfig({
  base: basePath,
  build: {
    outDir,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        id: basePath,
        start_url: basePath,
        scope: basePath,
        name: 'KotobaMM — Japan-Myanmar Dictionary',
        short_name: 'KotobaMM',
        description:
          'Pure Japanese-Myanmar Dictionary with Kanji Stroke Order, Conjugations, Pitch Accent, JLPT Grammar & Offline Study',
        theme_color: '#dc2626',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait-primary',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /\/api\/(word|kanji|search|jlpt|radicals)/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'kotobamm-api-cache',
              expiration: {
                maxEntries: 1500,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Offline dictionary bundles are version-busted via ?v=APP_VERSION_CODE,
            // so CacheFirst provides instant iPhone/iPad Airplane Mode support & auto-refreshes on new releases!
            urlPattern: /\/data\/mobile-.*\.json(\.gz)?(\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'kotobamm-mobile-bundle',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/downloads': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
