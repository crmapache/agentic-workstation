import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import { deviceOf, accountOf } from '@agentic-workstation/cloud-protocol/node-account'
import { configFromEnv } from '@agentic-workstation/cloud/config'
import { createCloud } from '@agentic-workstation/cloud/server'

import { CloudBooks } from '../cloud/cloud-books'
import { signedFetch, httpTransport } from '../cloud/cloud-client'
import { CloudKeys } from '../cloud/cloud-keys'
import { httpPages } from '../cloud/cloud-pages'
import { httpParts } from '../cloud/cloud-parts'
import type { StoredCloud } from '../cloud/cloud-service'
import { CloudService } from '../cloud/cloud-service'
import { JsonFile } from '../storage/json-file'
import { Vault } from '../storage/vault'
import type { StoredSite } from './artifact-site'
import { ArtifactSiteDesk } from './artifact-site'
import { textPage, artifactKit } from './artifact-test-kit'

/** Публичная сторона сквозь настоящий сервер: два компьютера автора и гость без входа. */
const HOST = 'pages.test'
const SECRET = Buffer.alloc(32, 3)
const closers: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

const server = async () => {
  const pageRoot = await mkdtemp(join(tmpdir(), 'aw-page-'))
  await mkdir(join(pageRoot, 'assets'))
  await writeFile(
    join(pageRoot, 'site.html'),
    '<html lang="en"><head><title>Artifact</title></head><body></body></html>',
  )
  const letters: string[] = []
  const cloud = createCloud(
    {
      ...configFromEnv({}),
      port: 0,
      dataDir: await mkdtemp(join(tmpdir(), 'aw-cloud-')),
      minFreeDiskBytes: 0,
      pagesHost: HOST,
      pageRoot,
    },
    () => undefined,
    Date.now,
    {
      code: (_to, code) => {
        letters.push(code)

        return Promise.resolve()
      },
      report: () => Promise.resolve(),
    },
  )
  const url = `http://127.0.0.1:${await cloud.listen(0)}`
  closers.push(() => cloud.close())

  // Привязать почту к аккаунту: публичные страницы без неё не открываются.
  const device = deviceOf(Buffer.alloc(32, 9))
  const post = async (signer: Parameters<typeof signedFetch>[1], path: string, body: object) =>
    (
      await signedFetch(
        url,
        signer,
      )({ method: 'POST', path, body: JSON.stringify(body), timeoutMs: 5000 })
    ).json() as Promise<{ session: string }>
  const info = { name: 'Mac', platform: 'mac', app: '1' }
  const email = 'max@example.com'
  await post({ account: device }, '/v1/sign-in/code', { email, device: info })
  const { session } = await post({ account: device }, '/v1/sign-in/check', {
    email,
    code: letters.at(-1),
  })
  await post({ account: accountOf(SECRET), device }, '/v1/account/claim', { session, device: info })

  return url
}

/** Компьютер автора: книга артефактов, облако и публичная сторона. */
const computer = async (url: string) => {
  const kit = await artifactKit()
  const vault = await Vault.load(join(kit.dir, 'cloud.vault'), {
    available: () => true,
    encrypt: (text) => Buffer.from(text),
    decrypt: (data) => data.toString(),
  })
  const keys = new CloudKeys(vault)
  await keys.replace(SECRET)
  const link: { site: ArtifactSiteDesk | null } = { site: null }
  const cloud = await CloudService.load({
    keys,
    file: new JsonFile<StoredCloud>(join(kit.dir, 'cloud.json')),
    book: new CloudBooks([kit.book]),
    transportFor: (signer) => httpTransport(url, signer),
    partsFor: (signer) => httpParts(url, signer),
    pagesFor: (signer) => httpPages(url, signer, httpParts(url, signer)),
    onPages: (revision) => {
      link.site?.refresh(revision).catch(() => undefined)
    },
    onState: () => undefined,
    revealKey: () => Promise.resolve(true),
    confirmSwitch: () => Promise.resolve(true),
    onSynced: (startedAt) => link.site?.synced(startedAt),
    onStale: () => link.site?.stale(),
    sync: { waitSeconds: 2, backoffMs: [30] },
  })
  const heard = vi.fn()
  const site = await ArtifactSiteDesk.load({
    service: kit.service,
    contents: kit.contents,
    file: new JsonFile<StoredSite>(join(kit.dir, 'artifact-pages.json')),
    pages: () => cloud.pages(),
    account: () => kit.book.account,
    hasEmail: () => true,
    onChange: () => undefined,
    onGuestWords: heard,
  })
  link.site = site
  kit.service.connectSite(site)
  kit.sync.connect(() => cloud.files())
  kit.book.onChange((change) => {
    if (change === 'local') void kit.sync.kick()
  })
  closers.push(
    kit.dispose,
    () => site.stop(),
    () => cloud.close(),
  )

  return { ...kit, cloud, site, heard }
}

const visit = (url: string, path: string, body?: object, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const ask = httpRequest(
      `${url}${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: { host: HOST, ...(body && { 'content-type': 'application/json' }), ...headers },
      },
      (reply) => {
        let text = ''
        reply.setEncoding('utf8').on('data', (chunk: string) => (text += chunk))
        reply.on('end', () => resolve({ status: reply.statusCode ?? 0, text }))
      },
    )
    ask.on('error', reject)
    ask.end(body && JSON.stringify(body))
  })
const until = (check: () => unknown) => vi.waitFor(check, { timeout: 8000, interval: 25 })
const GUEST = { 'x-guest': 'guest-guest-guest-guest-1' }

const opened = async () => {
  const url = await server()
  const mac = await computer(url)
  const picture = join(mac.dir, 'lake.svg')
  await writeFile(picture, '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"></svg>')
  const page = {
    ...textPage('Trip'),
    blocks: [
      {
        type: 'section',
        title: 'One',
        blocks: [
          { type: 'text', text: 'Hello there' },
          { type: 'image', src: picture },
        ],
      },
    ],
  }
  const saved = await mac.save(page)
  if (!saved.ok) throw new Error(saved.problems.join())
  const { id } = saved
  await until(() => expect(mac.book.pending).toBe(0))
  const shared = await mac.site.share(id, 'public', true)
  if (!shared.ok || !shared.link) throw new Error('страница не открылась')

  return { url, mac, id, key: shared.link }
}

describe('публичная страница сквозь сервер', () => {
  it('открывается гостю с картинкой, правка доезжает по той же ссылке', async () => {
    const { url, mac, id, key } = await opened()
    expect((await visit(url, `/${key}`)).text).toContain('Hello there')
    const src = Object.keys((await mac.service.page(id))?.assets ?? {})[0]?.slice(6)
    expect((await visit(url, `/${key}/f/${src}`)).text).toContain('<svg')

    await mac.save(textPage('Second try'), { id })
    // Правка агента гостям не видна, пока её не отпустил человек.
    expect(mac.service.cards()[0]).toMatchObject({ title: 'Second try', behind: { files: [] } })
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect((await visit(url, `/${key}`)).text).toContain('Hello there')
    mac.service.updateLink(id)
    expect(mac.service.cards()[0]?.behind).toBeNull()
    await until(async () => expect((await visit(url, `/${key}`)).text).toContain('Second try'))
    expect(mac.service.cards()[0]).toMatchObject({
      access: 'public',
      link: `https://pages.test/${key}`,
    })
  })

  it('слова гостя приходят автору сами, ответ виден гостю', async () => {
    const { url, mac, id, key } = await opened()
    const thread = randomUUID()
    const words = { id: randomUUID(), by: 'Anna', text: 'Why?' }
    await visit(
      url,
      `/${key}/threads`,
      { id: thread, at: { quote: 'Hello' }, message: words },
      GUEST,
    )
    await until(() => expect(mac.service.cards()[0]).toMatchObject({ comments: 1, fresh: true }))
    expect(mac.heard).toHaveBeenCalledTimes(1)

    await mac.service.act(id, {
      act: 'reply',
      threadId: thread,
      message: { id: randomUUID(), uid: 'owner', by: '', time: 0, text: 'Because' },
    })
    expect((await visit(url, `/${key}/threads`, undefined, GUEST)).text).toContain('Because')
    // Ответ агента гость видит под именем ИИ, а у автора он не считается чужим словом.
    const message = { id: randomUUID(), uid: 'owner', by: '', time: 0, text: 'Fixed' }
    await mac.service.act(id, { act: 'reply', threadId: thread, message }, 'claude')
    const seen = (await visit(url, `/${key}/threads`, undefined, GUEST)).text
    expect(seen).toContain('"by":"Claude","ai":"claude"')
    expect(mac.service.threads(id)[0]?.messages.map((one) => one.by)).toEqual([
      'Anna',
      'Max',
      'Claude',
    ])
    expect(mac.heard).toHaveBeenCalledTimes(1)
    mac.service.seen(id)
    expect(mac.service.cards()[0]?.fresh).toBe(false)
  })

  it('второй компьютер видит страницу, её содержание и ветки', async () => {
    const { url, key, id } = await opened()
    await visit(
      url,
      `/${key}/threads`,
      {
        id: randomUUID(),
        at: { block: 'One' },
        message: { id: randomUUID(), by: 'Anna', text: 'Hi' },
      },
      GUEST,
    )
    const windows = await computer(url)

    await until(() =>
      expect(windows.service.cards()).toMatchObject([{ id, access: 'public', comments: 1 }]),
    )
    await until(async () => expect((await windows.service.page(id))?.title).toBe('Trip'))
  })

  it('новый файл в открытой странице: гость его не получает, автор видит имя', async () => {
    const { url, mac, id, key } = await opened()
    const note = join(mac.dir, 'salary.csv')
    await writeFile(note, 'name,sum')
    const files = { type: 'files', items: [{ src: note, name: 'salary.csv' }] }
    const saved = await mac.save(
      { ...textPage('Trip'), blocks: [{ type: 'section', title: 'One', blocks: [files] }] },
      { id },
    )
    expect(saved.ok).toBe(true)
    // Цвет поменял человек, но неотпущенная правка с ним не уезжает.
    mac.service.setPalette(id, 'rose')

    expect(mac.service.cards()[0]?.behind).toEqual({ files: ['salary.csv'] })
    await until(async () =>
      expect((await visit(url, `/${key}`)).text).toContain('"palette":"rose"'),
    )
    expect((await visit(url, `/${key}`)).text).not.toContain('salary.csv')
  })

  it('вернул прежнюю версию человек - она сразу и по ссылке', async () => {
    const { url, mac, id, key } = await opened()
    const [first] = mac.service.versions(id)
    await mac.save(textPage('Second try'), { id })
    mac.service.updateLink(id)
    await until(async () => expect((await visit(url, `/${key}`)).text).toContain('Second try'))

    expect(await mac.service.restore(id, first?.id ?? '')).toBe(true)
    await until(async () => expect((await visit(url, `/${key}`)).text).toContain('Hello there'))
  })

  it('закрытая ссылка не открывается, страница остаётся у автора', async () => {
    const { url, mac, id, key } = await opened()
    expect(await mac.site.share(id, 'private', true)).toEqual({ ok: true, link: null })

    expect((await visit(url, `/${key}`)).status).toBe(404)
    expect(mac.service.cards()).toMatchObject([{ access: 'private', link: null }])
    // Открыли снова - имя новое: старая ссылка так и остаётся закрытой.
    const again = await mac.site.share(id, 'public', true)
    expect(again.ok && again.link).not.toBe(key)
  })

  it('закрыли - слова гостей остаются у автора заметками и на новую ссылку не попадают', async () => {
    const { url, mac, id, key } = await opened()
    const thread = randomUUID()
    const said = await visit(
      url,
      `/${key}/threads`,
      {
        id: thread,
        at: { quote: 'Hello' },
        message: { id: randomUUID(), by: 'Lena', text: 'Why?' },
      },
      GUEST,
    )
    expect(said.status).toBe(200)
    // Слово гостя до IDE ещё не доехало: его забирает само закрытие.
    expect(await mac.site.share(id, 'private', true)).toEqual({ ok: true, link: null })
    expect(mac.service.threads(id)).toMatchObject([
      { id: thread, messages: [{ by: 'Lena', text: 'Why?' }] },
    ])

    const again = await mac.site.share(id, 'public', true)
    const link = again.ok ? again.link : ''
    expect((await visit(url, `/${link}/threads`, undefined, GUEST)).text).not.toContain('Why?')
    expect(mac.service.threads(id)).toHaveLength(1)
  })

  it('удалённый артефакт уносит и публичную страницу', async () => {
    const { url, mac, id, key } = await opened()
    mac.service.erase([id])

    await until(async () => expect((await visit(url, `/${key}`)).status).toBe(404))
  })

  it('устаревший компьютер не открывает заново страницу, которую закрыли на другом', async () => {
    const { url, mac, id, key } = await opened()
    const pc = await computer(url)
    await until(async () => expect((await pc.service.page(id))?.title).toBe('Trip'))
    await pc.cloud.setEnabled(false)
    pc.service.setPalette(id, 'rose')
    expect(await mac.site.share(id, 'private', true)).toEqual({ ok: true, link: null })
    await until(() => expect(mac.book.pending).toBe(0))
    await pc.cloud.setEnabled(true)

    await until(() => expect(pc.service.cards()[0]).toMatchObject({ access: 'private' }))
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(mac.service.cards()[0]).toMatchObject({ access: 'private', link: null, palette: 'rose' })
    expect((await visit(url, `/${key}`)).status).toBe(404)
  })

  it('сервер потерял страницу - правка её заново не открывает', async () => {
    const { url, mac, id, key } = await opened()
    await mac.cloud.pages()?.remove(key)
    mac.service.setPalette(id, 'rose')

    await until(() =>
      expect(mac.service.cards()[0]).toMatchObject({ access: 'private', link: null }),
    )
    expect((await visit(url, `/${key}`)).status).toBe(404)
  })

  it('ссылку, открытую из другого аккаунта, закрытой не называет', async () => {
    const { url, mac, id, key } = await opened()
    await mac.cloud.join(Buffer.alloc(32, 5), { keySaved: true })
    await until(() => expect(mac.book.pending).toBe(0))

    expect(await mac.site.share(id, 'private', true)).toEqual({ ok: false, code: 'otherAccount' })
    expect((await visit(url, `/${key}`)).status).toBe(200)
    expect(mac.service.cards()[0]?.access).toBe('public')
  })

  it('без облака ссылку не открыть и не закрыть - так и сказано', async () => {
    const { url, mac, id, key } = await opened()
    await mac.cloud.setEnabled(false)

    expect(await mac.site.share(id, 'private', true)).toEqual({ ok: false, code: 'offline' })
    expect((await visit(url, `/${key}`)).status).toBe(200)
    expect(mac.service.cards()[0]?.access).toBe('public')
  })
})
