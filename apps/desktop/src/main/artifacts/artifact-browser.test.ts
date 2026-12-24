import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { IdePageData } from '@agentic-workstation/artifact-kit/page/messages'

import { BrowserPages } from './artifact-browser'

const SHA = 'a'.repeat(64)
let pages: BrowserPages
let versions: Record<string, string>

beforeEach(async () => {
  const root = await mkdtemp(join(tmpdir(), 'aw-browser-'))
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'local.html'), '<title>local</title>')
  await writeFile(join(root, 'ide.html'), '<title>ide</title>')
  await writeFile(join(root, 'assets', 'kit.js'), 'kit()')
  await writeFile(join(root, 'secret.txt'), 'secret')
  versions = { trip: 'v1' }
  pages = new BrowserPages({
    root,
    versionOf: (id) => versions[id] ?? null,
    page: (id, version) => Promise.resolve({ key: `${id}/${version}` } as IdePageData),
    file: (_id, _version, src) =>
      Promise.resolve(
        src === `asset:${SHA}` ? { path: join(root, 'secret.txt'), type: 'image/svg+xml' } : null,
      ),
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
