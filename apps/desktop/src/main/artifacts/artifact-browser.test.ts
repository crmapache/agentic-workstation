import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { IdePageData } from '@agentic-workstation/artifact-kit/page/messages'

import { BrowserPages } from './artifact-browser'

const SHA = 'a'.repeat(64)
const CANVAS: CanvasDoc = {
  kind: 'canvas',
  title: 'Card variants',
  files: { 'index.html': `asset:${SHA}`, 'img/a.svg': `asset:${SHA}` },
  assets: {},
}
let pages: BrowserPages
let versions: Record<string, string>

beforeEach(async () => {
  const root = await mkdtemp(join(tmpdir(), 'aw-browser-'))
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'local.html'), '<title>local</title>')
  await writeFile(join(root, 'ide.html'), '<title>ide</title>')
  await writeFile(join(root, 'assets', 'kit.js'), 'kit()')
  await writeFile(join(root, 'secret.txt'), 'secret')
  await writeFile(join(root, 'canvas.html'), '<title>tab</title>')
  await writeFile(join(root, 'canvas-bridge.js'), 'bridge()')
  versions = { trip: 'v1', proto: 'v1' }
  pages = new BrowserPages({
    root,
    versionOf: (id) => versions[id] ?? null,
    page: (id, version) => Promise.resolve({ key: `${id}/${version}` } as IdePageData),
    file: (_id, _version, src) =>
      Promise.resolve(
        src === `asset:${SHA}` ? { path: join(root, 'secret.txt'), type: 'image/svg+xml' } : null,
      ),
    canvas: (id, version) =>
      Promise.resolve(id === 'proto' && version.startsWith('v') ? CANVAS : null),
    isWhole: (version) => Promise.resolve(version !== 'v-part'),
  })
})
afterEach(() => pages.stop())

const get = (url: string, headers: Record<string, string> = {}, method = 'GET') =>
  new Promise<{ status: number; text: string; headers: Record<string, unknown> }>((done, fail) => {
    httpRequest(url, { method, headers }, (answer) => {
      const parts: Buffer[] = []
      answer.on('data', (part: Buffer) => parts.push(part))
      answer.on('end', () =>
        done({
          status: answer.statusCode ?? 0,
          text: Buffer.concat(parts).toString(),
          headers: answer.headers,
        }),
      )
    })
      .on('error', fail)
      .end()
  })

describe('страница в браузере автора', () => {
  it('открывается целиком: вход, содержание, сборка и кусок файла', async () => {
    const url = await pages.urlOf('trip')
    const page = await get(url)

    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}\/$/)
    expect(page).toMatchObject({ status: 200, text: '<title>local</title>' })
    expect(page.headers).toMatchObject({
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
    })
    expect(String(page.headers['content-security-policy'])).toContain("default-src 'none'")
    expect(JSON.parse((await get(`${url}page.json`)).text)).toEqual({ key: 'trip/v1' })
    expect((await get(`${url}assets/kit.js`)).text).toBe('kit()')
    expect(await get(`${url}f/${SHA}`, { range: 'bytes=0-2' })).toMatchObject({
      status: 206,
      text: 'sec',
    })
  })

  it('адрес у страницы один, и за ним всегда свежая версия; убрали её - ничего', async () => {
    const url = await pages.urlOf('trip')
    versions['trip'] = 'v2'
    expect(await pages.urlOf('trip')).toBe(url)
    expect((await get(`${url}page.json`)).text).toContain('trip/v2')

    delete versions['trip']
    expect((await get(url)).status).toBe(404)
  })

  it('без ключа, с чужим именем узла и мимо папки сборки - отказ', async () => {
    const url = await pages.urlOf('trip')
    const { origin, port } = new URL(url)

    expect((await get(`${origin}/`)).status).toBe(404)
    expect((await get(`${origin}/trip/`)).status).toBe(404)
    expect((await get(url, { host: `evil.example:${port}` })).status).toBe(404)
    expect((await get(`${url}assets/..%2fsecret.txt`)).status).toBe(404)
    expect((await get(`${url}secret.txt`)).status).toBe(404)
    expect((await get(url, {}, 'POST')).status).toBe(404)
  })
})

describe('холст в браузере автора', () => {
  it('вкладка держит холст фреймом и дальше этого адреса его не пускает', async () => {
    const url = await pages.urlOf('proto')
    const tab = await get(url)
    const page = JSON.parse((await get(`${url}page.json`)).text) as { title: string; src: string }

    expect(tab.text).toBe('<title>tab</title>')
    expect(String(tab.headers['content-security-policy'])).toContain("frame-src 'self'")
    expect(tab.headers['x-frame-options']).toBe('DENY')
    expect(page).toEqual({ title: 'Card variants', src: 'c/v1/index.html' })
  })

  it('сам холст живёт без адреса и без сети, мост - первым скриптом', async () => {
    const url = await pages.urlOf('proto')
    const canvas = await get(`${url}c/v1/index.html`)
    const { pathname } = new URL(url)
    const csp = String(canvas.headers['content-security-policy'])

    expect(csp).toMatch(/^sandbox allow-scripts allow-forms; default-src 'none'/)
    expect(csp).not.toMatch(/allow-same-origin|allow-modals|allow-popups|https?:/)
    expect(canvas.headers['access-control-allow-origin']).toBe('*')
    expect(canvas.headers['x-frame-options']).toBeUndefined()
    expect(canvas.text).toBe(`<script src="${pathname}c/v1/.aw/bridge.js"></script>secret`)
    expect((await get(`${url}c/v1/.aw/bridge.js`)).text).toBe('bridge()')
    expect((await get(`${url}c/v1/img/a.svg`)).headers['content-type']).toBe('image/svg+xml')
    expect((await get(`${url}c/v1/nope.js`)).status).toBe(404)
    expect((await get(`${url}c/other/index.html`)).status).toBe(404)
    // С другого компьютера приехали не все файлы: сломанную страницу не показываем.
    expect((await get(`${url}c/v-part/index.html`)).status).toBe(404)
  })

  it('прежняя версия открывается своим адресом, показанная на нём не подменяет её', async () => {
    versions['proto'] = 'v2'
    const url = await pages.urlOf('proto', 'v1')

    expect(await pages.urlOf('proto')).not.toBe(url)
    expect((await get(`${url}page.json`)).text).toContain('c/v1/')
    delete versions['proto']
    expect((await get(url)).status).toBe(404)
  })
})
