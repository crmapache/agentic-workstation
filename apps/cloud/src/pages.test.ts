import { createHash, randomUUID } from 'node:crypto'
import { rmSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { IncomingHttpHeaders } from 'node:http'
import { request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll, beforeEach } from 'vitest'

import { deviceOf } from '@agentic-workstation/cloud-protocol/node-account'
import type {
  PublishResponse,
  PageThreadsResponse,
} from '@agentic-workstation/cloud-protocol/pages-api'
import { pageFileId } from '@agentic-workstation/cloud-protocol/pages-api'

import type { CallOptions } from './__fixtures__/cloud-harness.ts'
import { fresh, laptop, stranger, useCloud } from './__fixtures__/cloud-harness.ts'

/** Публичные страницы (ADR 0279): автор отдаёт страницу, гость открывает её без входа и комментирует. */
const { state, start, call, putPart, fromDb } = useCloud()
const mac = deviceOf(Buffer.alloc(32, 7))
const info = { name: 'MacBook', platform: 'mac', app: '0.2.0' }

let root = ''
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'aw-page-'))
  mkdirSync(join(root, 'assets'))
  writeFileSync(
    join(root, 'site.html'),
    '<!doctype html><html lang="en"><head><title>Artifact</title><script type="module" src="./assets/site-1.js"></script></head><body></body></html>',
  )
  writeFileSync(join(root, 'assets', 'site-1.js'), 'console.log("kit")')
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

const picture = Buffer.alloc(1024 * 1024 + 500, 5)
const src = `asset:${createHash('sha256').update(picture).digest('hex')}`
const page = (more: Record<string, unknown> = {}) => ({
  title: 'Agent **week** </script><b>',
  lead: 'What happened',
  blocks: [{ type: 'section', title: 'One', blocks: [{ type: 'text', text: 'Hello there' }] }],
  ...more,
})
const withPicture = (type = 'image/png') =>
  page({
    blocks: [
      { type: 'section', title: 'One', blocks: [{ type: 'image', src, caption: 'A lake' }] },
    ],
    assets: { [src]: { name: 'lake.png', type, size: picture.length } },
  })
const request = (doc: unknown, key: string | null = null, guests = true) => ({
  key,
  guests,
  owner: 'Max',
  palette: 'sage',
  project: 'aw',
  day: '2026-12-23',
  doc,
})

const signUp = async (account = laptop, email = 'max@example.com') => {
  await call(mac, 'POST', '/v1/sign-in/code', { email, device: info })
  const { code } = state.letters.at(-1) ?? { code: '' }
  const { json } = await call<{ session: string }>(mac, 'POST', '/v1/sign-in/check', {
    email,
    code,
  })
  await call(
    account,
    'POST',
    '/v1/account/claim',
    { session: json.session, device: info },
    { device: mac },
  )
}
const publish = (
  doc: unknown,
  key: string | null = null,
  guests = true,
  options: CallOptions = { device: mac },
) => call<PublishResponse>(laptop, 'POST', '/v1/page', request(doc, key, guests), options)

type Answer = { status: number; body: Buffer; text: string; headers: IncomingHttpHeaders }
/** Гость: свой Host, без подписи. fetch своего Host не даёт. */
const visit = (
  path: string,
  {
    method = 'GET',
    body,
    headers = {},
  }: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) =>
  new Promise<Answer>((resolve, reject) => {
    const ask = httpRequest(
      `${state.base}${path}`,
      {
        method,
        headers: {
          host: 'pages.test',
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...headers,
        },
      },
      (reply) => {
        const chunks: Buffer[] = []
        reply.on('data', (chunk: Buffer) => chunks.push(chunk))
        reply.on('end', () => {
          const bytes = Buffer.concat(chunks)
          resolve({
            status: reply.statusCode ?? 0,
            body: bytes,
            text: bytes.toString('utf8'),
            headers: reply.headers,
          })
        })
      },
    )
    ask.on('error', reject)
    ask.end(body === undefined ? undefined : JSON.stringify(body))
  })

const ANNA = { 'x-guest': 'anna-anna-anna-anna-anna' }
const BORIS = { 'x-guest': 'boris-boris-boris-boris-b' }
const words = (text: string, by = 'Anna') => ({ id: randomUUID(), by, text })
const threadsOf = async (key: string, headers = ANNA) =>
  JSON.parse((await visit(`/${key}/threads`, { headers })).text) as {
    threads: {
      id: string
      resolved: boolean
      messages: { id: string; uid: string; by: string; ai?: string; text: string; gone?: boolean }[]
    }[]
    me: string
    revision: number
  }

beforeEach(async () => {
  await start({ pageRoot: root })
  await signUp()
})

const open = async (doc: unknown = page()) => {
  const { json } = await publish(doc)

  return json.key
}

describe('публичная страница', () => {
  it('открывается без входа, содержание - внутри разметки и тегов в нём нет', async () => {
    const key = await open()
    const shown = await visit(`/${key}`)

    expect(key).toMatch(/^[1-9A-HJ-NP-Za-km-z]{14}$/)
    expect(shown.status).toBe(200)
    expect(shown.text).toContain('<title>Agent week &lt;/script&gt;&lt;b&gt;</title>')
    expect(shown.text).toContain('Hello there')
    // Из содержания закрыть тег нельзя: «<» в данных - кодом.
    expect(shown.text.match(/<\/script>/g)).toHaveLength(2)
    expect(shown.text).toContain('src="/assets/site-1.js"')
    expect(shown.headers['x-robots-tag']).toContain('noindex')
    expect(shown.headers['content-security-policy']).toContain("script-src 'self'")
  })

  it('без почты аккаунт страниц не открывает', async () => {
    await call(stranger, 'POST', '/v1/push', { records: fresh(stranger, 1, 1) })

    expect((await call(stranger, 'POST', '/v1/page', request(page()))).json.error).toBe(
      'signed-out',
    )
  })

  it('картинки досылаются, и до последней страницы по ссылке нет', async () => {
    const first = await publish(withPicture())
    expect(first.json).toMatchObject({ published: false, missing: [src] })
    const { key } = first.json
    expect((await visit(`/${key}`)).status).toBe(404)

    const file = pageFileId(key, src)
    await putPart(laptop, `${file}.0`, picture.subarray(0, 1024 * 1024))
    expect((await publish(withPicture(), key)).json.published).toBe(false)
    await putPart(laptop, `${file}.1`, picture.subarray(1024 * 1024))
    expect((await publish(withPicture(), key)).json).toEqual({ key, published: true, missing: [] })

    const whole = await visit(`/${key}/f/${src.slice(6)}`)
    expect(whole.body.equals(picture)).toBe(true)
    expect(whole.headers['content-security-policy']).toContain('sandbox')
    const tail = await visit(`/${key}/f/${src.slice(6)}`, {
      headers: { range: `bytes=${1024 * 1024 - 10}-` },
    })
    expect(tail.status).toBe(206)
    expect(tail.body).toHaveLength(510)
    expect(tail.body.equals(picture.subarray(1024 * 1024 - 10))).toBe(true)
  })

  it('новая версия по той же ссылке; прежнее содержание и картинки уходят с сервера', async () => {
    const { key } = (await publish(withPicture())).json
    const file = pageFileId(key, src)
    await putPart(laptop, `${file}.0`, picture.subarray(0, 1024 * 1024))
    await putPart(laptop, `${file}.1`, picture.subarray(1024 * 1024))
    await publish(withPicture(), key)
    await publish(page({ title: 'Second' }), key)

    expect((await visit(`/${key}`)).text).toContain('<title>Second</title>')
    expect((await visit(`/${key}/f/${src.slice(6)}`)).status).toBe(404)
    expect(fromDb('SELECT COUNT(*) AS n FROM parts')).toBe(1)
  })

  it('часть не той длины - файл не доехал: лишних байт гость не получит', async () => {
    const { key } = (await publish(withPicture())).json
    const file = pageFileId(key, src)
    // Та же сумма, что у целого файла, но первая часть длиннее положенного.
    await putPart(laptop, `${file}.0`, picture.subarray(0, 1024 * 1024 + 20))
    await putPart(laptop, `${file}.1`, picture.subarray(1024 * 1024 + 20))

    expect((await publish(withPicture(), key)).json).toMatchObject({
      published: false,
      missing: [src],
    })
  })

  it('свой тип файла не показывается страницей: чужое браузер скачивает', async () => {
    const { key } = (await publish(withPicture('text/html'))).json
    const file = pageFileId(key, src)
    await putPart(laptop, `${file}.0`, picture.subarray(0, 1024 * 1024))
    await putPart(laptop, `${file}.1`, picture.subarray(1024 * 1024))
    await publish(withPicture('text/html'), key)
    const { headers } = await visit(`/${key}/f/${src.slice(6)}`)

    expect(headers['content-type']).toBe('application/octet-stream')
    expect(headers['content-disposition']).toContain('attachment')
  })

  it('имя домена сверяется без регистра, точки и порта: API на домене страниц не отвечает', async () => {
    for (const host of ['PAGES.test', 'pages.test:443', 'pages.test.'])
      expect((await visit('/v1/info', { headers: { host } })).status).toBe(404)
  })

  it('чужую страницу не переписать и не закрыть', async () => {
    const key = await open()
    await signUp(stranger, 'other@example.com')

    // Не «нет такой»: иначе сменивший почту автор решил бы, что ссылка закрыта, а она открывается.
    const asked = [
      await call(stranger, 'POST', '/v1/page', request(page(), key), { device: mac }),
      await call(stranger, 'POST', '/v1/page/delete', { key }, { device: mac }),
    ]
    expect(asked).toMatchObject([
      { status: 409, json: { error: 'other-account' } },
      { status: 409, json: { error: 'other-account' } },
    ])
    expect((await visit(`/${key}`)).status).toBe(200)
  })

  it('закрытая ссылка отвечает так же, как никогда не бывшая', async () => {
    const key = await open()
    await call(laptop, 'POST', '/v1/page/delete', { key }, { device: mac })
    const closed = await visit(`/${key}`)

    expect(closed.status).toBe(404)
    expect(closed.text).toBe((await visit('/11111111111111')).text)
    expect(fromDb('SELECT COUNT(*) AS n FROM parts')).toBe(0)
  })

  it('на домене страниц нет API, а в API нет страниц', async () => {
    const key = await open()

    expect((await visit('/v1/info')).status).toBe(404)
    expect((await call(null, 'GET', `/${key}`)).status).toBe(404)
  })

  it('неизвестный блок не публикуется', async () => {
    const reply = await publish(page({ blocks: [{ type: 'script', text: 'x' }] }))

    expect(reply.status).toBe(400)
  })

  it('удалённый аккаунт уносит свои страницы', async () => {
    const key = await open()
    await call(laptop, 'POST', '/v1/account/delete', {}, { device: mac })

    expect((await visit(`/${key}`)).status).toBe(404)
  })
})

describe('комментарии гостей', () => {
  const say = (
    key: string,
    text: string,
    headers: Record<string, string> = ANNA,
    id = randomUUID(),
  ) =>
    visit(`/${key}/threads`, {
      method: 'POST',
      headers,
      body: { id, at: { quote: 'Hello', before: '', after: ' there' }, message: words(text) },
    })

  it('гость пишет, автор видит, отвечает и решает', async () => {
    const key = await open()
    const id = randomUUID()
    expect((await say(key, 'Why?', ANNA, id)).status).toBe(200)
    const news = await call<PageThreadsResponse>(
      laptop,
      'GET',
      '/v1/pages/threads?since=0',
      undefined,
      { device: mac },
    )
    expect(news.json.pages).toMatchObject([
      { key, threads: [{ id, messages: [{ by: 'Anna', text: 'Why?' }] }] },
    ])

    const message = { ...words('Because', 'не я'), uid: 'owner', time: 1 }
    const act = { act: 'reply', threadId: id, message }
    expect((await call(laptop, 'POST', '/v1/page/act', { key, act }, { device: mac })).status).toBe(
      200,
    )
    await call(
      laptop,
      'POST',
      '/v1/page/act',
      { key, act: { act: 'resolve', threadId: id, resolved: true } },
      { device: mac },
    )
    const { threads, me } = await threadsOf(key)
    expect(threads[0]).toMatchObject({
      resolved: true,
      messages: [{ uid: me }, { uid: 'owner', by: 'Max', text: 'Because' }],
    })
  })

  it('ответ ИИ подписан им, а не автором; назваться ИИ гость не может', async () => {
    const key = await open()
    const id = randomUUID()
    await say(key, 'Why?', ANNA, id)
    const message = { ...words('Fixed', 'Claude'), uid: 'owner', time: 1, ai: 'claude' }
    const act = { act: 'reply', threadId: id, message }
    await call(laptop, 'POST', '/v1/page/act', { key, act }, { device: mac })
    const forged = await visit(`/${key}/threads/${id}/messages`, {
      method: 'POST',
      headers: ANNA,
      body: { ...words('Me too', 'Claude'), ai: 'claude' },
    })

    expect(forged.status).toBe(400)
    const [thread] = (await threadsOf(key)).threads
    expect(thread?.messages).toMatchObject([
      { by: 'Anna' },
      { uid: 'owner', by: 'Claude', ai: 'claude', text: 'Fixed' },
    ])
    expect(thread?.messages[0]).not.toHaveProperty('ai')
  })

  it('метка гостя у каждой страницы своя, а ключ его на сервер не ложится', async () => {
    const [one, two] = [await open(), await open()]
    await say(one, 'x')

    expect((await threadsOf(one)).me).not.toBe((await threadsOf(two)).me)
    expect(fromDb("SELECT COUNT(*) AS n FROM page_messages WHERE uid LIKE '%anna%'")).toBe(0)
  })

  it('чужое гость не удаляет и не решает, своё - может', async () => {
    const key = await open()
    const id = randomUUID()
    await say(key, 'mine', ANNA, id)
    const [thread] = (await threadsOf(key)).threads
    const message = thread?.messages[0]?.id ?? ''
    const wipe = (headers: Record<string, string>) =>
      visit(`/${key}/threads/${id}/messages/${message}`, { method: 'DELETE', headers })

    expect((await wipe(BORIS)).status).toBe(404)
    expect(
      (await visit(`/${key}/threads/${id}`, { method: 'DELETE', headers: BORIS })).status,
    ).toBe(404)
    expect((await wipe(ANNA)).status).toBe(200)
    // Последнее живое сообщение уносит ветку.
    expect((await threadsOf(key)).threads).toEqual([])
  })

  it('ветку, где писали другие, гость целиком не уносит', async () => {
    const key = await open()
    const id = randomUUID()
    await say(key, 'mine', ANNA, id)
    await visit(`/${key}/threads/${id}/messages`, {
      method: 'POST',
      headers: BORIS,
      body: words('me too', 'Boris'),
    })

    expect((await visit(`/${key}/threads/${id}`, { method: 'DELETE', headers: ANNA })).status).toBe(
      404,
    )
    expect((await threadsOf(key)).threads[0]?.messages).toHaveLength(2)
  })

  it('без перемен веток не пересылает, новое будит IDE автора', async () => {
    const key = await open()
    const { revision } = await threadsOf(key)
    expect((await visit(`/${key}/threads?since=${revision}`, { headers: ANNA })).status).toBe(204)

    await call(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 1) }, { device: mac })
    const waiting = call<{ pagesRevision: number }>(
      laptop,
      'GET',
      '/v1/pull?since=1&wait=20&pages=0',
      undefined,
      { device: mac },
    )
    const started = Date.now()
    setTimeout(() => void say(key, 'hey'), 60)
    expect((await waiting).json.pagesRevision).toBeGreaterThan(0)
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('комментарии выключены - ни читать, ни писать', async () => {
    const key = await open()
    await publish(page(), key, false)

    expect((await say(key, 'x')).status).toBe(404)
    expect((await visit(`/${key}/threads`, { headers: ANNA })).status).toBe(404)
    expect((await visit(`/${key}`)).text).toContain('"canComment":false')
  })

  it('слишком длинное, пустое и без метки гостя не принимает', async () => {
    const key = await open()

    expect((await say(key, 'x'.repeat(2001))).status).toBe(400)
    expect((await say(key, '   ')).status).toBe(400)
    expect((await say(key, 'x', {})).status).toBe(404)
    expect(
      (await visit(`/${key}/threads`, { method: 'POST', headers: ANNA, body: 'мусор' })).status,
    ).toBe(400)
  })

  it('с одного адреса пишут не чаще предела', async () => {
    await state.cloud?.close()
    await start({ pageRoot: root, guestWordsPerMinute: 2, trustProxy: true })
    await signUp()
    const key = await open()
    const from = (ip: string) => ({ ...ANNA, 'x-forwarded-for': ip })
    const codes = [
      await say(key, '1', from('203.0.113.5')),
      await say(key, '2', from('203.0.113.5')),
      await say(key, '3', from('203.0.113.5')),
      await say(key, '4', from('198.51.100.9')),
    ].map((reply) => reply.status)

    expect(codes).toEqual([200, 200, 429, 200])
  })

  it('слова гостей занимают место автора и возвращают его вместе со страницей', async () => {
    const key = await open()
    const used = () => fromDb('SELECT artifact_bytes AS n FROM accounts')
    const before = used()
    const said = words('x'.repeat(1500))
    await visit(`/${key}/threads`, {
      method: 'POST',
      headers: ANNA,
      body: { id: randomUUID(), at: { quote: 'Hello' }, message: said },
    })
    const after = used()
    expect(after - before).toBeGreaterThan(1500)

    const [thread] = (await threadsOf(key)).threads
    await visit(`/${key}/threads/${thread?.id}/messages/${said.id}`, {
      method: 'DELETE',
      headers: ANNA,
    })
    expect(used()).toBe(before)

    await say(key, 'ещё', ANNA)
    await call(laptop, 'POST', '/v1/page/delete', { key }, { device: mac })
    expect(used()).toBe(0)
  })

  it('открытых веток у одного гостя - не больше тридцати, на странице - не без конца', async () => {
    const key = await open()
    const codes: number[] = []
    for (let index = 0; index < 32; index += 1) codes.push((await say(key, 'раз', ANNA)).status)

    expect(codes.filter((code) => code === 200)).toHaveLength(30)
    expect(codes.at(-1)).toBe(413)
    expect((await say(key, 'другой', BORIS)).status).toBe(200)
  })

  it('автору новое приходит порциями: сотни страниц одним ответом не собираются', async () => {
    const key = await open()
    const other = await open()
    await say(key, 'раз', ANNA)
    await say(other, 'два', ANNA)
    const all = (await call(laptop, 'GET', '/v1/pages/threads?since=0', undefined, { device: mac }))
      .json as { pages: { key: string }[]; more?: boolean }

    expect(all.pages.map((one) => one.key)).toEqual([key, other])
    expect(all.more).toBeUndefined()
  })

  it('запрос не JSON - отказ: форма с чужого сайта за гостя ничего не отправит', async () => {
    const key = await open()
    const reply = await visit(`/${key}/report`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: { reason: 'spam' },
    })

    expect(reply.status).toBe(400)
    expect(state.reports).toEqual([])
  })

  it('на страницу в сутки - одно письмо, а записываются все жалобы', async () => {
    const key = await open()
    for (let index = 0; index < 3; index += 1)
      await visit(`/${key}/report`, { method: 'POST', body: { reason: 'spam' } })

    expect(state.reports).toHaveLength(1)
    expect(fromDb('SELECT COUNT(*) AS n FROM page_reports')).toBe(3)
  })

  it('гость перестал читать - ответ обрывается, а не висит в памяти', async () => {
    await start({ pageRoot: root, pageStallMs: 150 })
    await signUp()
    const { key } = (await publish(withPicture())).json
    const file = pageFileId(key, src)
    await putPart(laptop, `${file}.0`, picture.subarray(0, 1024 * 1024))
    await putPart(laptop, `${file}.1`, picture.subarray(1024 * 1024))
    await publish(withPicture(), key)
    const socket = connect(Number(new URL(state.base).port), '127.0.0.1')
    socket.write(`GET /${key}/f/${src.slice(6)} HTTP/1.1\r\nHost: pages.test\r\n\r\n`)
    socket.pause()

    // Место на отдачу вернулось: следующий гость получает файл целиком.
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect((await visit(`/${key}/f/${src.slice(6)}`)).body.equals(picture)).toBe(true)
    socket.destroy()
  })

  it('жалоба записывается и уходит письмом', async () => {
    const key = await open()

    expect(
      (await visit(`/${key}/report`, { method: 'POST', body: { reason: 'spam' } })).status,
    ).toBe(200)
    expect(
      (await visit(`/${key}/report`, { method: 'POST', body: { reason: 'so what' } })).status,
    ).toBe(400)
    expect(state.reports).toEqual([{ link: `https://pages.test/${key}`, reason: 'spam' }])
    expect(fromDb('SELECT COUNT(*) AS n FROM page_reports')).toBe(1)
  })
})
