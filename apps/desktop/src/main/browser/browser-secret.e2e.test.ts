import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { it, expect, afterAll, describe, beforeAll, beforeEach } from 'vitest'

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { APP, loginDraft, secretsKit } from '../secrets/secret-test-kit'
import { SecretsLink } from '../secrets/secrets-link'
import { createBrowserSource } from '../connectors/kinds/browser/browser-tools'
import { liveChrome } from './__fixtures__/live-chrome'
import type { LiveChrome } from './__fixtures__/live-chrome'

/**
 * Секрет хранилища на живой странице (ADR 0168, 0306): панель Clipboard страницы KVM, отказы на
 * остальных больших полях, запрет скриптов, пока набранное в поле, и ответы без значения. Пароль
 * выдуманный; маска шлюза здесь не стоит - видно, что инструменты сами его не отдают.
 *
 *   pnpm --filter @agentic-workstation/browser-extension build
 *   AGENTIC_WORKSTATION_BROWSER_E2E=1 pnpm --filter @agentic-workstation/desktop exec vitest run src/main/browser/browser-secret.e2e.test.ts
 */

// Без кеша страниц: из него «назад» вернул бы документ живым, с отметкой на поле, а мимо него Chrome
// грузит страницу заново и сам дополняет поля прежним текстом - это и проверяется.
const live = await liveChrome('--disable-features=BackForwardCache')

const PASSWORD = 'hunter2-Very$ecret'
const PIN = '4826'

/** Разметка панели GLKVM 1.10.3: удачная отправка чистит поле без события, неудачная - нет. */
const PANEL = `<div class="paste-board"><div class="input-box"><textarea rows="4" style="max-height: 400px" placeholder="Please input your text"></textarea></div>
<button onclick="paste()">Paste To Remote Device</button></div>
<script>
  const paste = async () => {
    const box = document.querySelector('.paste-board textarea')
    const answer = await fetch('/print', { method: 'POST', body: box.value })
    if (answer.ok) box.value = ''
  }
</script>`

const KVM = `<!doctype html><title>GLKVM</title><input aria-label="Elsewhere">${PANEL}
<script>if (location.search === '?steal') document.querySelector('textarea').addEventListener('mouseup', () =>
  setTimeout(() => document.querySelector('input').focus()))</script>`

const PLAIN = `<!doctype html><title>Plain</title>
<form><label>Password <input type="password"></label><label>PIN <input type="text"></label></form>
<label>Comment <textarea></textarea></label>
<div role="textbox" contenteditable aria-label="Message" style="height:40px;border:1px solid"></div>
<button onclick="document.querySelector('form').remove()">Sign in</button>`

const text = (result: CallToolResult): string =>
  result.content.map((item) => (item.type === 'text' ? item.text : `[${item.type}]`)).join('\n')

describe.skipIf(!live)('секрет хранилища на живой странице', () => {
  const chrome = live as LiveChrome
  const printed: string[] = []
  let fails = false
  const server = createServer((request, response) => {
    if (request.url === '/print') {
      let body = ''

      request.on('data', (chunk) => (body += String(chunk)))
      request.on('end', () => {
        printed.push(body)
        response.writeHead(fails ? 500 : 200)
        response.end()
      })

      return
    }

    const pages: Record<string, string> = {
      '/kvm': KVM,
      '/plain': PLAIN,
      '/framed': '<!doctype html><title>Framed</title><iframe src="/kvm" title="Inner"></iframe>',
    }

    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(
      pages[(request.url ?? '').split('?')[0] ?? ''] ?? '<!doctype html><title>x</title>',
    )
  })
  const answers: string[] = []
  let source: ReturnType<typeof createBrowserSource>
  let base = ''

  const callAs = async (
    conversationId: string,
    name: string,
    args: Record<string, unknown> = {},
    signal?: AbortSignal,
  ) => {
    const answer = text(
      await source.callTool(name, args, signal, {
        id: conversationId,
        projectPath: APP,
        workDir: APP,
        conversationId,
      }),
    )

    answers.push(answer)

    return answer
  }
  const call = (name: string, args: Record<string, unknown> = {}, signal?: AbortSignal) =>
    callAs('chat', name, args, signal)
  const open = (path: string, host = base) => call('open', { url: `${host}${path}` })
  const refOf = async (name: string) => {
    const snap = await call('snapshot')

    return new RegExp(`"${name}"[^\\n]*\\[ref=((?:f\\d+)?e\\d+)\\]`).exec(snap)?.[1] ?? snap
  }
  const password = { entry: 'KVM', field: 'password' }
  const typeSecret = async (name: string, secret: object = password, signal?: AbortSignal) =>
    call('type', { ref: await refOf(name), secret }, signal)
  /** Глазами самой страницы, мимо инструментов: что в поле и закрыто ли оно точками. */
  const field = (selector: string) =>
    chrome.inPage<{ value: string; dots: boolean; marked: boolean }>(
      base,
      `const el = document.querySelector(${JSON.stringify(selector)})
      return { value: el.value ?? el.innerText, dots: getComputedStyle(el).webkitTextSecurity === 'disc', marked: 'awSecret' in el.dataset }`,
    )
  const evaluates = async () => (await call('evaluate', { expression: '1 + 1' })) === '2'
  const BOX = '.paste-board textarea'
  const EMPTY = { value: '', dots: false, marked: false }

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve))

    const kit = await secretsKit()
    const link = new SecretsLink()

    link.service = kit.service
    link.access = kit.access
    await kit.save(
      loginDraft({
        title: 'KVM',
        urls: ['http://127.0.0.1', 'http://localhost'],
        password: PASSWORD,
      }),
    )
    await kit.save(loginDraft({ title: 'Pin', urls: ['http://127.0.0.1'], password: PIN }))
    await kit.save(loginDraft({ title: 'Other', urls: ['https://github.com'], password: PASSWORD }))
    source = createBrowserSource(chrome.hubs.installed, undefined, undefined, link)
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  beforeEach(async () => {
    fails = false
    printed.length = 0
    answers.length = 0
    await call('finish')
  })

  afterAll(async () => {
    await source.dispose()
    await chrome.close()
    await new Promise((resolve) => server.close(resolve))
  })

  /** Ни один ответ хода не повторил ни значения, ни его начала. */
  const expectSilence = () => {
    expect(answers.join('\n')).not.toContain(PASSWORD.slice(0, 3))
    expect(answers.join('\n')).not.toContain(PIN)
  }

  it('панель Clipboard страницы KVM берёт пароль: точки, отказ скрипту, на ноутбук уходит ровно он', async () => {
    await open('/kvm')
    expect(await typeSecret('Please input your text')).toContain('password of \\"KVM\\"')
    expect(await field(BOX)).toEqual({ value: PASSWORD, dots: true, marked: true })
    expect(
      await call('evaluate', { expression: 'document.querySelector("textarea").value' }),
    ).toMatch(/scripts are off/)

    const snap = await call('snapshot')

    expect(snap).toContain('•••')
    await call('snapshot', { since: Number(/Snapshot (\d+)/.exec(snap)?.[1]) })
    await call('click', { ref: await refOf('Paste To Remote Device') })
    await expect.poll(() => printed).toEqual([PASSWORD])
    await expect.poll(async () => (await field(BOX)).value).toBe('')
    expect(await evaluates()).toBe(true)
    expect(await field(BOX)).toEqual(EMPTY)
    expectSilence()
  })
  it('fill кладёт пароль в панель так же', async () => {
    await open('/kvm')
    await call('fill', {
      fields: [{ ref: await refOf('Please input your text'), secret: password }],
    })
    expect(await field(BOX)).toEqual({ value: PASSWORD, dots: true, marked: true })
    expectSilence()
  })

  it('вкладка человека, взятая по ссылке, - так же, как своя', async () => {
    const tabId = await chrome.inWorker<number>(
      `return (await chrome.tabs.create({ url: '${base}/kvm', active: false })).id`,
    )

    try {
      await expect.poll(() => call('tabs')).toContain(`/${tabId}@`)

      const tab = new RegExp(`chrome-tab:\\S+/${tabId}@\\S+`).exec(await call('tabs'))?.[0]

      await call('take', { tab })
      await typeSecret('Please input your text')
      expect(await field(BOX)).toEqual({ value: PASSWORD, dots: true, marked: true })

      // Чат закончил, вкладка осталась у человека: следующий чат пароля не увидит.
      await call('finish')
      await callAs('next', 'take', { tab })
      expect(await callAs('next', 'evaluate', { expression: '1 + 1' })).toMatch(/scripts are off/)
      expect(await callAs('next', 'snapshot')).toContain('•••')
      expectSilence()
      await callAs('next', 'finish')
    } finally {
      await chrome.inWorker(`await chrome.tabs.remove(${tabId})`)
    }
  })

  it('фокус увели сразу после нажатия - пароль всё равно в панели и больше нигде', async () => {
    await open('/kvm?steal')
    await typeSecret('Please input your text')
    expect((await field(BOX)).value).toBe(PASSWORD)
    expect((await field('input')).value).toBe('')
  })

  it('отправка не удалась: пароль в поле под точками, скриптам отказ, пустой текст всё снимает', async () => {
    fails = true
    await open('/kvm')
    await typeSecret('Please input your text')
    await call('click', { ref: await refOf('Paste To Remote Device') })
    await expect.poll(() => printed).toEqual([PASSWORD])
    expect(await field(BOX)).toEqual({ value: PASSWORD, dots: true, marked: true })
    expect(await evaluates()).toBe(false)
    await call('type', { ref: await refOf('Please input your text'), text: '' })
    expect(await field(BOX)).toEqual(EMPTY)
    expect(await evaluates()).toBe(true)
    expectSilence()
  })

  it('обычный текст после отправленного пароля виден, и скрипты работают', async () => {
    await open('/kvm')
    await typeSecret('Please input your text')
    await call('click', { ref: await refOf('Paste To Remote Device') })
    await expect.poll(async () => (await field(BOX)).value).toBe('')
    await call('type', { ref: await refOf('Please input your text'), text: 'ls -la' })
    expect(await field(BOX)).toEqual({ value: 'ls -la', dots: false, marked: false })
    expect(await call('snapshot')).toContain('ls -la')
    expect(await evaluates()).toBe(true)
  })

  it('обычный текст поверх пароля открыт, дописанный к нему - под точками и без эха', async () => {
    await open('/kvm')
    await typeSecret('Please input your text')

    const ref = await refOf('Please input your text')

    await call('type', { ref, text: 'one\ntwo', append: true })
    expect(await field(BOX)).toMatchObject({ dots: true, marked: true })
    expectSilence()
    await call('type', { ref, text: 'plain' })
    expect(await field(BOX)).toEqual({ value: 'plain', dots: false, marked: false })
  })

  it('send, которому дали поле с паролем, не повторяет его в отказе', async () => {
    await open('/kvm')
    await typeSecret('Please input your text', { entry: 'Pin', field: 'password' })
    const refused = await call('send', {
      field: await refOf('Please input your text'),
      text: 'hi',
      key: 'Enter',
      approval: 'yes, send it',
    })

    expect(refused).toContain('•••')
    expectSilence()
  })

  it('отмена вернула стёртый пароль - он снова под точками и скриптам не виден', async () => {
    await open('/kvm')
    await typeSecret('Please input your text')
    await call('type', { ref: await refOf('Please input your text'), text: '' })
    expect(await field(BOX)).toEqual(EMPTY)
    await chrome.inPage(
      base,
      `document.querySelector('${BOX}').focus(); document.execCommand('undo')`,
    )
    expect(await field(BOX)).toEqual({ value: PASSWORD, dots: true, marked: true })
    expect(await evaluates()).toBe(false)
    expect(await call('snapshot')).toContain('•••')
    expectSilence()
  })

  it('короткий PIN снимок тоже не показывает', async () => {
    await open('/kvm')
    await typeSecret('Please input your text', { entry: 'Pin', field: 'password' })
    expect((await field(BOX)).value).toBe(PIN)
    expect(await call('snapshot')).toContain('•••')
    expectSilence()
  })

  it('ушли со страницы и вернулись «назад» - пароля в поле нет', async () => {
    await open('/kvm')
    await typeSecret('Please input your text')
    await call('navigate', { url: `${base}/plain` })
    await call('back')
    await expect.poll(() => chrome.inPage(base, 'return location.pathname')).toBe('/kvm')
    expect(await field(BOX)).toEqual(EMPTY)
  })

  it('большое поле, редактор, фрейм и чужой адрес - отказ, поле пустое и без отметок', async () => {
    const refused = /goes only into a one-line text or password field/

    await open('/plain')
    expect(await typeSecret('Comment')).toMatch(refused)
    expect(await field('textarea')).toEqual(EMPTY)
    expect(await typeSecret('Message')).toMatch(refused)
    expect(await field('[contenteditable]')).toEqual(EMPTY)

    await open('/framed')
    expect(await typeSecret('Please input your text')).toMatch(refused)

    const local = base.replace('127.0.0.1', 'localhost')

    await open('/kvm', local)
    expect(await typeSecret('Please input your text')).toMatch(refused)
    expect(await chrome.inPage(local, `return document.querySelector('${BOX}').value`)).toBe('')
  })

  it('пароль другого сайта в панель не идёт', async () => {
    await open('/kvm')
    expect(
      await typeSecret('Please input your text', { entry: 'Other', field: 'password' }),
    ).toMatch(/github\.com|site/)
    expect(await field(BOX)).toEqual(EMPTY)
  })

  it('обычное поле пароля: скрипту отказ, пока поле с паролем на странице', async () => {
    await open('/plain')
    await typeSecret('Password')
    expect(await evaluates()).toBe(false)
    // Поле пароля и так под точками: страницу входа не метим.
    expect((await field('[type=password]')).marked).toBe(false)
    await call('click', { ref: await refOf('Sign in') })
    expect(await evaluates()).toBe(true)
    expectSilence()
  })

  it('два поля: опустело одно - запрет остаётся; новый документ его снимает', async () => {
    await open('/plain')
    await typeSecret('Password')
    await typeSecret('PIN', { entry: 'Pin', field: 'password' })
    expect(await field('[type=text]')).toEqual({ value: PIN, dots: true, marked: true })
    expect(await call('snapshot')).toContain('•••')
    await call('type', { ref: await refOf('Password'), text: '' })
    expect(await evaluates()).toBe(false)
    await call('reload')
    expect(await evaluates()).toBe(true)
    expectSilence()
  })

  it('скрипт и снимок одним заходом с набором ничего не видят', async () => {
    await open('/plain')

    const ref = await refOf('PIN')
    const typing = call('type', { ref, secret: password })

    await expect
      .poll(async () => (await field('[type=text]')).value.length, { interval: 10 })
      .toBeGreaterThan(2)

    const [script, snap] = await Promise.all([
      call('evaluate', { expression: 'document.querySelector("[type=text]").value' }),
      call('snapshot'),
    ])

    expect((await field('[type=text]')).dots).toBe(true)
    await typing
    expect(script).toMatch(/scripts are off/)
    expect(snap).toContain('•••')
    expectSilence()
  })

  it('Stop посреди набора: начало пароля под точками, скрипту и снимку не видно', async () => {
    await open('/plain')

    const ref = await refOf('PIN')
    const stop = new AbortController()
    const typing = call('type', { ref, secret: password }, stop.signal)

    await expect
      .poll(async () => (await field('[type=text]')).value.length, { interval: 10 })
      .toBeGreaterThan(2)
    stop.abort()
    await typing.catch(() => undefined)

    const left = await field('[type=text]')

    expect(PASSWORD.startsWith(left.value) && left.value !== PASSWORD).toBe(true)
    expect(left).toMatchObject({ dots: true, marked: true })
    expect(await evaluates()).toBe(false)
    expect(await call('snapshot')).toContain('•••')
    expectSilence()
  })

  it('без секрета на странице снимок показывает поля как раньше', async () => {
    await open('/plain')
    await call('type', { ref: await refOf('PIN'), text: 'hello' })
    expect(await call('snapshot')).toContain('"hello"')
    expect(await evaluates()).toBe(true)
  })
})
