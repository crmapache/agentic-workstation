import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { PROJECT, shelfKit } from '../attachments/__fixtures__/shelf-kit'
import { createBrowserSource } from '../connectors/kinds/browser/browser-tools'
import { liveChrome } from './__fixtures__/live-chrome'
import type { LiveChrome } from './__fixtures__/live-chrome'

/**
 * Файлы на странице в проекте с замком (ADR 0302) - на живом Chromium с собранным расширением: окно
 * выбора не открывается, кнопка загрузки, поле, фрейм другого сайта и перетаскивание получают копию с
 * полки.
 *
 *   pnpm --filter @agentic-workstation/browser-extension build
 *   AGENTIC_WORKSTATION_BROWSER_E2E=1 pnpm --filter @agentic-workstation/desktop exec vitest run src/main/browser/browser-files.e2e.test.ts
 */

const live = await liveChrome()

/** Кнопка сама заводит поле файла - так делают почта и чаты; страница пишет, что ей дали. */
const UPLOADER = `<script>
  const show = async (files) => {
    document.getElementById('out').textContent =
      (await Promise.all([...files].map(async (file) => file.name + '=' + await file.text()))).join(';')
  }
  const pick = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.onchange = () => show(input.files)
    input.click()
  }
</script>`

const page = (frame: string) => `<!doctype html><title>Upload</title>
<button onclick="pick()">Attach</button>
<button onclick="document.getElementById('menu').hidden = false">More</button>
<div id="menu" hidden><button onclick="pick()">From this device</button></div>
<button onclick="showOpenFilePicker().catch((error) => { document.getElementById('out').textContent = error.name })">Native picker</button>
<label>Plain field <input type="file" onchange="show(this.files)"></label>
<div role="textbox" contenteditable aria-label="Message" style="height:60px;border:1px solid"
  ondragover="event.preventDefault()" ondrop="event.preventDefault(); show(event.dataTransfer.files)"></div>
<p id="out">nothing</p>
<iframe src="${frame}" title="Form" width="300" height="120"></iframe>${UPLOADER}`

const FRAME = `<!doctype html><button onclick="pick()">Frame attach</button><p id="out">nothing</p>${UPLOADER}`

const text = (result: CallToolResult): string =>
  result.content.map((item) => (item.type === 'text' ? item.text : `[${item.type}]`)).join('\n')

describe.skipIf(!live)('файлы на живой странице в проекте с замком', () => {
  const chrome = live as LiveChrome
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo

    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(request.url === '/frame' ? FRAME : page(`http://localhost:${port}/frame`))
  })
  const launch = { id: 'p1', projectPath: PROJECT, workDir: PROJECT, conversationId: 'chat' }
  let kit: Awaited<ReturnType<typeof shelfKit>>
  let source: ReturnType<typeof createBrowserSource>
  let file = ''

  const call = (name: string, args: Record<string, unknown> = {}) =>
    source.callTool(name, args, undefined, launch)
  const refOf = async (name: string) => {
    const snap = text(await call('snapshot'))

    return new RegExp(`"${name}"[^\\n]*\\[ref=((?:f\\d+)?e\\d+)\\]`).exec(snap)?.[1] ?? snap
  }
  const out = async () =>
    JSON.parse(
      text(await call('evaluate', { expression: "document.getElementById('out').textContent" })),
    ) as string
  const reset = () =>
    call('evaluate', {
      expression: "void (document.getElementById('out').textContent = 'nothing')",
    })

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve))
    kit = await shelfKit()
    source = createBrowserSource(
      chrome.hubs.installed,
      undefined,
      undefined,
      null,
      null,
      undefined,
      kit.link,
    )

    const entry = await kit
      .desk()
      .check(await kit.file('invoice.txt', 'December'), 'Invoice', 'Vlad', undefined)

    file = `aw://attachment/${entry.id}`

    const { port } = server.address() as AddressInfo

    await call('open', { url: `http://127.0.0.1:${port}/` })
  })

  afterAll(async () => {
    await source.dispose()
    await kit.dispose()
    await chrome.close()
    await new Promise((resolve) => server.close(resolve))
  })

  it('кнопка, которая сама заводит поле файла', async () => {
    const result = await call('upload', { ref: await refOf('Attach'), files: [file] })

    expect(text(result)).toContain('invoice.txt')
    await expect.poll(out).toBe('invoice.txt=December')
  })

  it('обычное поле файла', async () => {
    await reset()
    await call('upload', { ref: await refOf('Plain field'), files: [file] })
    await expect.poll(out).toBe('invoice.txt=December')
  })

  it('пункт меню: сначала нажать, потом ответить без ref', async () => {
    await reset()

    const opened = await call('upload', { ref: await refOf('More'), files: [file] })

    expect(text(opened)).toMatch(/did not make the page ask for a file/)

    const clicked = await call('click', { ref: await refOf('From this device') })

    expect(text(clicked)).toMatch(/The page asks for a file/)
    await call('upload', { files: [file] })
    await expect.poll(out).toBe('invoice.txt=December')
  })

  it('форма во фрейме другого сайта', async () => {
    const ref = await refOf('Frame attach')

    expect(ref).toMatch(/^f\d+e\d+$/)

    const result = await call('upload', { ref, files: [file] })

    expect(text(result)).toContain('"attached"')
    await expect.poll(async () => text(await call('snapshot'))).toMatch(/invoice\.txt=December/)
  })

  it('перетаскивание в поле сообщения', async () => {
    await reset()

    const result = await call('upload', { ref: await refOf('Message'), files: [file], drop: true })

    expect(text(result)).toContain('"attached"')
    await expect.poll(out).toBe('invoice.txt=December')
  })

  it('своё окно выбора страницы: файл туда не попадает, совет - перетащить', async () => {
    await reset()

    const result = await call('upload', { ref: await refOf('Native picker'), files: [file] })

    expect(result.isError).toBe(true)
    expect(text(result)).toMatch(/drop: true/)
    expect(await out()).not.toContain('invoice')
  })
})
