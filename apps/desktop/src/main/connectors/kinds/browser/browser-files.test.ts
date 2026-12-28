import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { SEND_STATE } from '../../../browser/send-scripts'
import { PROJECT, shelfKit } from '../../../attachments/__fixtures__/shelf-kit'
import { FakeHub } from '../../../browser/__fixtures__/fake-hub'
import { createBrowserSource } from './browser-tools'

// Файлы на странице в проекте с замком (ADR 0302): окно выбора Chrome не открывает, а файл страница
// получает только с полки.

const text = (result: CallToolResult): string =>
  result.content.map((item) => (item.type === 'text' ? item.text : `[${item.type}]`)).join('\n')

const sources: ReturnType<typeof createBrowserSource>[] = []
let kit: Awaited<ReturnType<typeof shelfKit>>

beforeEach(async () => {
  kit = await shelfKit()
})

afterEach(async () => {
  await Promise.all(sources.splice(0).map((source) => source.dispose()))
  await kit.dispose()
})

const composer = {
  kind: 'editable',
  text: 'Hi',
  focused: true,
  composer: '',
  unnamed: 1,
  conversation: 'Vlad',
}

/**
 * Страница с кнопкой «Attach» и полем файла; ask - она просит файл. Нажатие по кнопке и перетаскивание
 * проверяет настоящий Chrome (browser.e2e.test.ts).
 */
const page = async ({ frame }: { frame?: string } = {}) => {
  const hub = new FakeHub()
  const given: { files: unknown; node: unknown; frame: string | undefined }[] = []

  hub.connect('work', 'Work')
  if (frame) hub.frameTargets = [{ frameId: frame, url: 'https://form.example' }]
  hub.cdp.set('Accessibility.getFullAXTree', () => ({
    nodes: [
      { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
      {
        nodeId: '2',
        parentId: '1',
        role: { value: 'button' },
        name: { value: 'Attach' },
        backendDOMNodeId: 5,
      },
      {
        nodeId: '3',
        parentId: '1',
        role: { value: 'button' },
        name: { value: 'Choose File' },
        backendDOMNodeId: 6,
      },
    ],
  }))

  let resolved = 0

  hub.cdp.set('DOM.resolveNode', (params) => {
    resolved = Number(params['backendNodeId'])

    return { object: { objectId: `node-${resolved}` } }
  })
  hub.cdp.set('Runtime.callFunctionOn', (params) => {
    const fn = String(params['functionDeclaration'])

    // Поле сообщения с набранным и превью картинки без имени.
    if (fn === SEND_STATE) return { result: { value: composer } }

    return {
      result: {
        value: {
          gone: false,
          value: fn.includes("this.type === 'file'") ? params['objectId'] === 'node-6' : null,
        },
      },
    }
  })
  hub.cdp.set('DOM.setFileInputFiles', (params, _profile, target) => {
    given.push({ files: params['files'], node: params['backendNodeId'], frame: target })

    return {}
  })

  const ask = () => {
    const tabId = hub.requests.findLast(({ params }) => params['tabId'])?.params['tabId'] as number

    hub.emit('work', {
      type: 'event',
      name: 'cdp-event',
      data: {
        tabId,
        method: 'Page.fileChooserOpened',
        params: { frameId: 'F', mode: 'selectSingle', backendNodeId: 77 },
        ...(frame && { frame }),
      },
    })
  }

  const source = createBrowserSource(hub, undefined, undefined, null, null, undefined, kit.link)
  const launch = { id: 'p1', projectPath: PROJECT, workDir: PROJECT, conversationId: 'chat' }

  sources.push(source)

  const call = (name: string, args: Record<string, unknown> = {}) =>
    source.callTool(name, args, undefined, launch)

  await call('open', { url: 'https://mail.example' })

  const snap = text(await call('snapshot'))
  const refOf = (name: string) =>
    new RegExp(`"${name}" \\[ref=(e\\d+)\\]`).exec(snap)?.[1] ?? 'missing'
  const checked = async (name = 'invoice.txt') =>
    kit.desk().check(await kit.file(name), 'Invoice MZ4', 'Vlad', undefined)

  return { hub, given, call, ask, refOf, checked }
}

const intercepted = (hub: FakeHub) =>
  hub.requests
    .filter(({ params }) => params['method'] === 'Page.setInterceptFileChooserDialog')
    .map(({ params }) => params['frame'])

describe('файлы на странице в проекте с замком', () => {
  it('окно выбора файла придержано во вкладке и во фреймах других процессов', async () => {
    const { hub } = await page({ frame: 'OOP' })

    expect(intercepted(hub)).toContain(undefined)
    expect(intercepted(hub)).toContain('OOP')
  })

  it('файл мимо полки не уходит: ни путём из проекта, ни названный человеком', async () => {
    const { given, call, refOf } = await page()
    const result = await call('upload', {
      ref: refOf('Choose File'),
      files: [await kit.file('invoice.txt')],
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toMatch(/not on the shelf.*check_file/)
    expect(given).toEqual([])
  })

  it('в поле файла - проверенная копия', async () => {
    const { given, call, refOf, checked } = await page()
    const entry = await checked()
    const result = await call('upload', { ref: refOf('Choose File'), files: [entry.id] })

    expect(text(result)).toMatch(/"attached": \[\s*"invoice.txt"/)
    expect(given).toMatchObject([{ files: [kit.desk().pathOf(entry)], node: 6 }])
  })

  it('страница попросила файл - модель узнаёт и отвечает без ref, в том же фрейме', async () => {
    const { given, call, ask, checked } = await page({ frame: 'OOP' })
    const entry = await checked()

    ask()

    expect(text(await call('tabs'))).toMatch(/asks for a file.*upload without ref/)

    await call('upload', { files: [entry.id] })
    expect(given).toMatchObject([{ files: [kit.desk().pathOf(entry)], node: 77, frame: 'OOP' }])

    // Просьба - одна: второй раз отвечать не на что.
    expect((await call('upload', { files: [entry.id] })).isError).toBe(true)
  })

  it('два файла туда, где просят один, - ни одного', async () => {
    const { given, call, ask, checked } = await page()
    const files = [(await checked('a.txt')).id, (await checked('b.txt')).id]

    ask()

    const result = await call('upload', { files })

    expect(text(result)).toMatch(/one file at a time/)
    expect(given).toEqual([])
  })

  it('скрипт, собирающий файл, и вставка файла из буфера - отказ', async () => {
    const { call } = await page()

    kit.world.clipboard = { files: ['/Users/me/old.pdf'], image: false }

    expect(text(await call('evaluate', { expression: 'new DataTransfer()' }))).toMatch(
      /may not put files on a page/,
    )
    expect(text(await call('press', { keys: 'ControlOrMeta+V' }))).toMatch(/old.pdf/)
    expect((await call('press', { keys: 'Escape' })).isError).toBeFalsy()
  })

  it('сообщение с файлом, карточку которого человек не видел, не уходит', async () => {
    const { call, refOf, checked } = await page()
    const entry = await checked()

    kit.world.lastWord = 1

    const result = await call('send', {
      field: refOf('Attach'),
      text: 'Hi',
      key: 'Enter',
      files: [entry.id],
      approval: 'отправь',
    })

    expect(text(result)).toMatch(/has not seen invoice.txt yet/)
  })

  it('файл, который send не назвал, за превью без имени не спрячется', async () => {
    const { call, refOf, checked } = await page()
    const entry = await checked()

    await call('upload', { ref: refOf('Choose File'), files: [entry.id] })

    const result = await call('send', {
      field: refOf('Attach'),
      text: 'Hi',
      key: 'Enter',
      approval: 'отправь',
    })

    expect(text(result)).toMatch(/You attached invoice.txt here.*Nothing was sent/)
  })
})
