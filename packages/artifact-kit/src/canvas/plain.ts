import type { Asset } from '../schema/document.ts'

/**
 * Холст (ADR 0315): артефакт, который агент собирает обычной веб-страницей, - прототип экрана с
 * вариантами. Блоков и палитры у него нет; содержание - файлы, как их отдал бы локальный сервер.
 */
export const CANVAS_KIND = 'canvas'

/** С этого файла холст открывается. */
export const CANVAS_ENTRY = 'index.html'

/** Содержание версии холста: где какой файл лежит. Сами байты - файлами артефакта, как картинки. */
export type CanvasDoc = {
  kind: typeof CANVAS_KIND
  title: string
  /** Путь внутри холста - адрес файла: `index.html`, `assets/app.js`. */
  files: Record<string, string>
  /** Исходники сборки одним архивом: по ним холст правят из другого чата. */
  source?: string | undefined
  /** Снимок первого экрана: обложка на полке и в чате. */
  cover?: string | undefined
  /** Все файлы версии: страница, исходники и обложка. */
  assets: Record<string, Asset>
}

export const isCanvasDoc = (doc: { kind?: string | undefined }): doc is CanvasDoc =>
  doc.kind === CANVAS_KIND

/** Типы файлов холста. Чего здесь нет, на страницу не попадает. */
export const CANVAS_TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  wasm: 'application/wasm',
}

export const canvasTypeOf = (path: string): string | null =>
  CANVAS_TYPES[/\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? ''] ?? null

/** Часть пути, которую откроет и Mac, и Windows: без разделителей, служебных и управляющих знаков. */
const PART = /^[^/\\:*?"<>|\p{Cc}]+$/u
const PATH_MAX = 300

/** Путь исходника: от корня папки, без выхода наверх. Имя с точкой ему можно. */
export const isSourcePath = (path: string): boolean =>
  path.length <= PATH_MAX &&
  path.split('/').every((part) => PART.test(part) && part !== '.' && part !== '..')

/** Путь внутри холста: то же, но без имён с точкой - там живёт мост (BRIDGE_PATH). */
export const isCanvasPath = (path: string): boolean =>
  isSourcePath(path) && !path.split('/').some((part) => part.startsWith('.'))

/** Сколько файлов и байтов берёт один холст: это прототип, а не сайт целиком. */
export const CANVAS_LIMITS = {
  files: 120,
  bytes: 30 * 1024 * 1024,
  sourceFiles: 300,
  sourceBytes: 8 * 1024 * 1024,
} as const
