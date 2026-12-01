import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative Pfade: läuft unter https://<name>.github.io/<repo>/ ebenso wie lokal
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // Eigener Service Worker (src/sw.ts) für das Teilen-Menü (Web Share Target)
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Registrierung als eigene Datei statt Inline-Script (CSP ohne 'unsafe-inline' für Scripts)
      injectRegister: 'script',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Karteikarten – Haushalt',
        short_name: 'Karteikarten',
        description: 'Haushaltsaufgaben nach der Index-Card-Methode, komplett offline.',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#f7f4ec',
        theme_color: '#2b5d8a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        // Aufgabenlisten und Backups über das Teilen-Menü öffnen (Android, installierte App)
        share_target: {
          action: './share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [
              {
                name: 'file',
                accept: ['text/csv', 'text/comma-separated-values', 'application/json', 'text/plain', '.csv', '.json'],
              },
            ],
          },
        },
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
      },
    }),
  ],
});
