/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // Registrierung als eigene Datei statt Inline-Script (CSP ohne 'unsafe-inline' für Scripts)
      injectRegister: 'script',
      includeAssets: ['icon.svg'],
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
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
