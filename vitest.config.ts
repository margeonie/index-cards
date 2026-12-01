import { defineConfig } from 'vitest/config';

// Eigene Test-Konfiguration ohne PWA-Plugin. Start über scripts/vitest.mjs (siehe dort).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
