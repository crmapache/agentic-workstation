import { resolve } from 'node:path'

import { defineConfig } from 'vite'

/**
 * Мост холста (ADR 0315) отдельной сборкой: обычный скрипт одним файлом, а не модуль. Модуль выполняется
 * после разметки, а мосту нужно успеть раньше первого скрипта прототипа.
 */
export default defineConfig({
  build: {
    target: 'chrome130',
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: resolve(import.meta.dirname, 'src/canvas/bridge.ts'),
      formats: ['iife'],
      name: 'awCanvasBridge',
      fileName: () => 'canvas-bridge.js',
    },
  },
})
