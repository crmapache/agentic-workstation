import { resolve } from 'node:path'

import { defineConfig } from 'vite'

/**
 * Витрина (`pnpm dev`, порт 5323) и сборка страницы артефакта: одна и та же страница для окна IDE
 * (ide.html), для браузера её автора (local.html) и для публичной ссылки (site.html).
 */
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5323, strictPort: true, open: false },
  build: {
    target: 'chrome130',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        ide: resolve(import.meta.dirname, 'ide.html'),
        local: resolve(import.meta.dirname, 'local.html'),
        site: resolve(import.meta.dirname, 'site.html'),
      },
    },
  },
})
