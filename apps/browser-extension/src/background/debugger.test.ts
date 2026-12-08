import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { Debuggers } from './debugger'
import { MethodError } from './method-error'

/** Кадр вкладки: адрес и то, что расширение запомнило в мире своих скриптов в нём. */
type Frame = { href: string; tail?: unknown; refusesReplace?: boolean }

const PAGE = 'https://youtrack.example/issue/ITS-32100'
const YOUTRACK_TAIL = '#locale=en&editable=false'

let tab: { url: string; frames: Frame[] }
let commands: string[]

const frame = (href: string, options: Partial<Frame> = {}): Frame => ({ href, ...options })

/**
 * Проверка Chrome 156 (проверено на Chrome for Testing): отладчик расширения пускают во вкладку,
 * только если пускают в каждый её кадр, - и при подключении, и на каждой команде. about:srcdoc -
 * только ровно такой, кадр другого расширения - никогда.
 */
const chromeCheck = (): void => {
  for (const { href } of tab.frames) {
    if (href.startsWith('chrome-extension://')) {
      throw new Error('Cannot access a chrome-extension:// URL of different extension')
    }

    if (href.startsWith('chrome://')) throw new Error('Cannot access a chrome:// URL')

    if (href.startsWith('about:srcdoc') && href !== 'about:srcdoc') {
      throw new Error(
        `Cannot access contents of url "${href}". Extension manifest must request permission to access this host.`,
      )
    }
  }
}

/**
 * Функция расширения в кадре: location и history - кадра, глобальное мира скриптов - его же (у
 * каждого кадра своё), на время вызова.
 */
const runIn = (target: Frame, func: () => unknown): unknown => {
  const scope = globalThis as { agenticWorkstationSrcdocTail?: unknown }

  vi.stubGlobal('location', {
    href: target.href,
    protocol: new URL(target.href).protocol,
    pathname: new URL(target.href).pathname,
  })
  vi.stubGlobal('history', {
    state: null,
    replaceState: (_state: unknown, _title: string, url: string) => {
      if (target.refusesReplace) throw new Error('The navigation was cancelled.')

      target.href = new URL(url).href
    },
  })

  if (target.tail === undefined) delete scope.agenticWorkstationSrcdocTail
  else scope.agenticWorkstationSrcdocTail = target.tail

  try {
    return func()
  } finally {
    target.tail = scope.agenticWorkstationSrcdocTail
    delete scope.agenticWorkstationSrcdocTail
  }
}

const fakeChrome = {
  debugger: {
    attach: () => {
      chromeCheck()

      return Promise.resolve()
    },
    detach: () => Promise.resolve(),
    sendCommand: (_target: unknown, method: string) => {
      chromeCheck()
      commands.push(method)

      return Promise.resolve({})
    },
    onEvent: { addListener: () => undefined },
    onDetach: { addListener: () => undefined },
  },
  scripting: {
    executeScript: ({ func }: { func: () => unknown }) =>
      Promise.resolve(
        tab.frames.map((target, frameId) => ({ frameId, result: runIn(target, func) })),
      ),
  },
  tabs: { get: () => Promise.resolve({ url: tab.url }) },
}

const debuggers = () =>
  new Debuggers(
    () => undefined,
    () => undefined,
  )

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )

  return error instanceof MethodError ? `${error.code}: ${error.message}` : String(error)
}

beforeEach(() => {
  tab = { url: PAGE, frames: [frame(PAGE)] }
  commands = []
  vi.stubGlobal('chrome', fakeChrome)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('отладчик во вкладке с кадром about:srcdoc (ADR 0170)', () => {
  it('кадр с хвостом адреса не закрывает вкладку: снимок и команды идут, хвост потом возвращается', async () => {
    // Описание задачи YouTrack - кадр srcdoc, который дописал себе хвост.
    const description = frame(`about:srcdoc${YOUTRACK_TAIL}`)

    tab.frames.push(description)

    const tabs = debuggers()

    await tabs.attach(7)
    await tabs.send(7, 'Accessibility.getFullAXTree', {})
    await tabs.send(7, 'Page.captureScreenshot', {})

    expect(commands).toContain('Accessibility.getFullAXTree')
    expect(commands).toContain('Page.captureScreenshot')
    expect(description.href).toBe('about:srcdoc')

    await tabs.detach(7)

    expect(description.href).toBe(`about:srcdoc${YOUTRACK_TAIL}`)
    expect(description.tail).toBeUndefined()
  })

  it('хвост, дописанный уже при подключённом отладчике, снимается на ближайшей команде', async () => {
    const late = frame('about:srcdoc')
    const tabs = debuggers()

    tab.frames.push(late, frame('about:blank#x'))
    await tabs.attach(7)
    late.href = 'about:srcdoc#late'

    await expect(tabs.send(7, 'Runtime.evaluate', {})).resolves.toEqual({})
    expect(late.href).toBe('about:srcdoc')

    expect(late.tail).toBe('#late')

    // Кадр сменил адрес сам, пока работал агент: его новый адрес не трогают.
    late.href = 'about:srcdoc#mine'
    await tabs.detach(7)

    expect(late.href).toBe('about:srcdoc#mine')
    expect(late.tail).toBeUndefined()
  })

  it('кадр другого расширения - отказ blocked-frame с его схемой, хвосты srcdoc - на месте', async () => {
    const description = frame(`about:srcdoc${YOUTRACK_TAIL}`)

    tab.frames.push(description, frame('chrome-extension://passwords/menu.html'))

    expect(await codeOf(debuggers().attach(7))).toMatch(
      /^blocked-frame: .*a frame inside the page \(chrome-extension:\/\/\)/,
    )
    expect(description.href).toBe(`about:srcdoc${YOUTRACK_TAIL}`)
  })

  it('кадр, который не отдал хвост, - отказ blocked-frame с его адресом, а не «нельзя во вкладку»', async () => {
    tab.frames.push(frame('about:srcdoc#stuck', { refusesReplace: true }))

    expect(await codeOf(debuggers().attach(7))).toMatch(/^blocked-frame: .*\(about:srcdoc#stuck\)/)
  })

  it('закрытая самой страницей вкладка - по-прежнему attach-failed', async () => {
    tab = { url: 'chrome://settings/', frames: [frame('chrome://settings/')] }

    expect(await codeOf(debuggers().attach(7))).toBe(
      "attach-failed: Can't control this tab: Cannot access a chrome:// URL",
    )
  })
})
