import { createReadStream } from 'node:fs'
import { stat, readdir, readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

import type { Plugin } from 'vite'

import {
  PDFJS_ASSET_DIRS,
  PDFJS_ASSETS_FOLDER,
  PDFJS_SKIPPED_ASSET,
} from './src/shared/pdfjs-assets'

const ASSET_DIRS: ReadonlySet<string> = new Set(Object.values(PDFJS_ASSET_DIRS))

/** Тип ответа dev-сервера: wasm - своим типом, иначе браузер не разберёт его потоком. */
const CONTENT_TYPES: ReadonlyMap<string, string> = new Map([
  ['.wasm', 'application/wasm'],
  ['.js', 'text/javascript'],
  ['.ttf', 'font/ttf'],
])

/** Файл ресурса из пути запроса `<папка>/<имя>`; чужая папка, вложенность и `..` - null. */
const assetOf = (packageRoot: string, url: string): string | null => {
  const [folder, name, ...rest] = decodeURIComponent(url.split('?')[0] ?? '')
    .replace(/^\/+/, '')
    .split('/')

  if (!folder || !name || rest.length > 0 || !ASSET_DIRS.has(folder)) return null
  if (name.startsWith('.') || name.includes('\\') || PDFJS_SKIPPED_ASSET.test(name)) return null

  return join(packageRoot, folder, name)
}

/**
 * Ресурсы pdf.js рядом с окном (ADR 0161): в dev их отдаёт сервер Vite по
 * `/pdfjs/<папка>/<файл>`, в сборке они ложатся в out/renderer/pdfjs. Окно называет pdf.js
 * этот адрес от своего index.html - в dev это http, в приложении file://.
 */
export const pdfjsAssetsPlugin = (root: string): Plugin => {
  const packageRoot = join(root, 'node_modules/pdfjs-dist')

  return {
    name: 'agentic-workstation:pdfjs-assets',
    configureServer(server) {
      server.middlewares.use(`/${PDFJS_ASSETS_FOLDER}`, (request, response, next) => {
        const file = assetOf(packageRoot, request.url ?? '')

        if (!file) return next()

        stat(file).then(
          (info) => {
            if (!info.isFile()) return next()

            response.setHeader(
              'Content-Type',
              CONTENT_TYPES.get(extname(file)) ?? 'application/octet-stream',
            )
            createReadStream(file).pipe(response)
          },
          () => next(),
        )
      })
    },
    async generateBundle() {
      for (const folder of ASSET_DIRS) {
        const names = await readdir(join(packageRoot, folder))

        for (const name of names.filter((entry) => !PDFJS_SKIPPED_ASSET.test(entry))) {
          this.emitFile({
            type: 'asset',
            fileName: `${PDFJS_ASSETS_FOLDER}/${folder}/${name}`,
            source: await readFile(join(packageRoot, folder, name)),
          })
        }
      }
    },
  }
}
