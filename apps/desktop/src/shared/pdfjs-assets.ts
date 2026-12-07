/**
 * Ресурсы pdf.js, которые он догружает по ходу разбора документа (ADR 0161): карты кодировок
 * (CJK без встроенного шрифта), стандартные шрифты PDF, wasm-декодеры сканов (JPEG 2000,
 * JBIG2) и профиль цвета CMYK. Лежат папкой рядом с index.html окна: в dev их отдаёт сервер
 * Vite, в сборке они в out/renderer. Одно описание на сборку и окно.
 */
export const PDFJS_ASSETS_FOLDER = 'pdfjs'

/** Папки пакета pdfjs-dist по параметрам getDocument, которые на них указывают. */
export const PDFJS_ASSET_DIRS = {
  cMapUrl: 'cmaps',
  standardFontDataUrl: 'standard_fonts',
  wasmUrl: 'wasm',
  iccUrl: 'iccs',
} as const

/**
 * Файлы, которые окну не нужны: движок скриптов PDF (QuickJS). Скрипты документа IDE не
 * исполняет - просмотр, а не формы с логикой.
 */
export const PDFJS_SKIPPED_ASSET = /quickjs/i
