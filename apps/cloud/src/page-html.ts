import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { constants, brotliCompressSync } from 'node:zlib'

/**
 * Собранная страница кита (packages/artifact-kit, site.html) в памяти: один HTML на все страницы и
 * десяток файлов с отпечатком в имени. Сжата один раз, при запуске.
 */
export type StaticFile = { type: string; plain: Buffer; brotli: Buffer | null }

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
}

const squeezed = (bytes: Buffer, quality: number) =>
  brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } })

export type PageBundle = { template: string; assets: ReadonlyMap<string, StaticFile> }

/** null - страница не собрана: облако работает, а публичные ссылки честно отвечают 503. */
export const loadPageBundle = (root: string): PageBundle | null => {
  const html = join(root, 'site.html')
  if (!existsSync(html)) return null
  const assets = new Map<string, StaticFile>()

  for (const name of readdirSync(join(root, 'assets'))) {
    const type = TYPES[extname(name)]
    if (!type) continue
    const plain = readFileSync(join(root, 'assets', name))
    assets.set(`/assets/${name}`, {
      type,
      plain,
      brotli: type.startsWith('font/') ? null : squeezed(plain, 9),
    })
  }

  return { template: readFileSync(html, 'utf8'), assets }
}

const esc = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char,
  )

/**
 * Данные - блоком JSON прямо в разметке: страница рисуется без второго запроса. «<» уходит кодом,
 * поэтому закрыть тег изнутри содержания нельзя.
 */
export const pageHtml = (
  template: string,
  page: { title: string; lead: string; lang: string; data: object },
): Buffer => {
  const title = esc(page.title)
  const head = [
    `<title>${title}</title>`,
    '<meta name="robots" content="noindex, nofollow">',
    `<meta property="og:title" content="${title}">`,
    '<meta property="og:type" content="article">',
    ...(page.lead ? [`<meta property="og:description" content="${esc(page.lead)}">`] : []),
  ].join('')
  const data = JSON.stringify(page.data).replace(/</g, '\\u003c')

  return Buffer.from(
    template
      .replace('<html lang="en">', `<html lang="${esc(page.lang)}">`)
      .replace('<title>Artifact</title>', () => head)
      // Ссылки сборки относительные, а страница стоит в корне домена.
      .replaceAll('"./assets/', '"/assets/')
      .replace(
        '</head>',
        () => `<script type="application/json" id="aw-page">${data}</script></head>`,
      ),
  )
}

export const brotliPage = (html: Buffer) => squeezed(html, 4)

export const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** Файл автора сам ничего не исполняет: svg со скриптом внутри остаётся картинкой. */
export const FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

/** Закрытая и никогда не бывшая страница отвечают одинаково: по ответу их не различить. */
export const goneHtml = (words: { title: string; text: string }): Buffer =>
  Buffer.from(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(words.title)}</title><style>html{font:400 17px/27px system-ui,sans-serif;color:#1c1d24;background:#fff}body{display:grid;place-content:center;min-height:100vh;margin:0;padding:24px;box-sizing:border-box;text-align:center}h1{margin:0 0 8px;font-size:30px;line-height:38px;letter-spacing:-.03em}p{margin:0;max-width:420px;color:#666874}</style></head><body><div><h1>${esc(words.title)}</h1><p>${esc(words.text)}</p></div></body></html>`,
  )
