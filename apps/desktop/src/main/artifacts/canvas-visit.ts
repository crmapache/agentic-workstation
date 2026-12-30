import type { WebContents } from 'electron'

import type { FolderFile } from './canvas-folder'
import { PROBES } from './canvas-probe'
import type { Measured } from './canvas-probe'

const NOTES_MAX = 12
/** Слово страницы длиннее - уже не сообщение, а вываленные данные. */
const SAID_MAX = 4000
/** Столько сообщений живая страница не пишет: каждое приходит в главный процесс, и цикл забил бы его память. */
const CHATTER_MAX = 2000
/** Снимок для модели: выше этого текст на нём не прочесть, остальное - следующим куском. */
const SHOT_HEIGHT = 1800

export const CANVAS_WIDTHS = { phone: 390, tablet: 820, desktop: 1440 } as const

/** Обложка полки: первый экран обычного окна вдвое меньше. */
const COVER = { width: 1280, height: 800, scale: 0.5 }

export type LabAsk = {
  files: readonly FolderFile[]
  /** Ширины, с которых нужны снимки. */
  shots: readonly number[]
  /** Ширины, на которых только меряем. */
  measures: readonly number[]
  /** Что стоит после `#` в адресе. */
  hash: string
  /** Нажать по очереди и навести мышь перед снимком. */
  clicks: readonly string[]
  hover: string | null
  /** С какой высоты снимать длинную страницу. */
  from: number
  withCover: boolean
}

export type LabShot = { width: number; height: number; from: number; jpeg: Buffer }

export type LabReport = {
  /** Страница сломана: скрипт упал, файл не нашёлся, холст полез в сеть. С этим не сохраняем. */
  problems: string[]
  /** Стоит взглянуть, но бывает и задумано: console.error, вылезшее за край. */
  notes: string[]
  pages: { width: number; height: number }[]
  shots: LabShot[]
  cover: Buffer | null
}

/** Сколько видно по высоте на этой ширине: телефон, планшет, окно. */
const heightFor = (width: number): number => (width < 600 ? 844 : width < 1000 ? 1100 : 900)

/**
 * Слова Chromium для агента: адрес черновика - путём файла, а о правиле CSP хватает самого нарушения. Одна
 * ошибка на трёх ширинах так остаётся одной строкой.
 */
export const quiet = (text: string): string =>
  text
    .slice(0, SAID_MAX)
    .replace(/aw-page:\/\/canvas-[\w-]+\/draft\//g, '')
    .replace(/\?\d+x\d+(?=[:#)\s]|$)/g, '')
    .replace(/ violates the following Content Security Policy directive[\s\S]*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400)

/** Список слов страницы: дальше предела он ничего нового агенту не скажет, а память занимает. */
const add = (list: Set<string>, text: string) => {
  if (list.size < NOTES_MAX) list.add(text)
}

export type Draft = { files: ReadonlyMap<string, Buffer>; missing: Set<string> }

type CdpException = { exceptionDetails: { text: string; exception?: { description?: string } } }
type CdpConsole = { type: string; args: { value?: unknown; description?: string }[] }

/** Аргумент console.error словами: строка - как есть, объект - как его описал Chromium. */
const saidIn = ({ value, description }: CdpConsole['args'][number]): string =>
  typeof value === 'string' ? value : (description ?? JSON.stringify(value) ?? '')

type CdpLog = { entry: { source: string; level: string; text: string } }

/** Один заход невидимого окна: открыть, дождаться, измерить, снять. */
export class LabVisit {
  private readonly problems = new Set<string>()
  private readonly notes = new Set<string>()
  private readonly pages: LabReport['pages'] = []
  private readonly shots: LabShot[] = []
  /** Процесс страницы умер: отчёт об этом, а не вечное ожидание ответа от него. */
  readonly crashed: Promise<LabReport>
  private isGone = false
  private chatter = 0
  private readonly gone: (why: string) => void

  constructor(
    private readonly contents: WebContents,
    private readonly draft: Draft,
    private readonly base: string,
  ) {
    let tell: (report: LabReport) => void = () => undefined
    this.crashed = new Promise((done) => {
      tell = done
    })
    this.gone = (why) => {
      if (this.isGone) return
      this.isGone = true
      tell(this.broken(why))
    }
    contents.on('render-process-gone', () =>
      this.gone('the page crashed: it takes too much memory'),
    )
  }

  broken(problem: string): LabReport {
    add(this.problems, problem)

    return this.result(null)
  }

  async report(ask: LabAsk): Promise<LabReport> {
    await this.attach()
    const widths = [...new Set([...ask.shots, ...ask.measures])]

    for (const width of widths) {
      await this.open(width, heightFor(width), ask.hash)
      const page = await this.probe<Measured>(PROBES.measure)
      this.pages.push({ width, height: page.height })
      if (page.isEmpty) add(this.problems, 'the page is empty: nothing is drawn on it')
      for (const wide of page.wide) add(this.notes, `at ${width} px: ${wide}`)
      if (ask.shots.includes(width)) await this.shoot(ask, width, page.height)
    }

    return this.result(ask.withCover ? await this.cover(ask.hash) : null)
  }

  private result(cover: Buffer | null): LabReport {
    for (const path of this.draft.missing) {
      add(
        this.problems,
        path.startsWith('/')
          ? `${path}: a path from the root does not open in a canvas, make it relative`
          : `${path}: the page asks for this file, and it is not in the folder`,
      )
    }

    return {
      problems: [...this.problems].slice(0, NOTES_MAX),
      notes: [...this.notes].slice(0, NOTES_MAX),
      pages: this.pages.toSorted((a, b) => a.width - b.width),
      shots: this.shots,
      cover,
    }
  }

  private async attach() {
    const { contents } = this
    contents.setAudioMuted(true)
    contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-frame-navigate', (event) => {
      if (event.url.startsWith(this.base) || event.url.startsWith('about:')) return
      event.preventDefault()
      add(this.notes, `the page tried to open ${quiet(event.url).slice(0, 120)} by itself`)
    })
    // Команды отладчика окну, где ещё нет страницы, роняют весь Electron, а не отвечают отказом.
    await contents.loadURL('about:blank')
    contents.debugger.attach('1.3')
    contents.debugger.on('message', (_event, method: string, params: unknown) =>
      this.heard(method, params),
    )
    for (const domain of ['Page', 'Runtime', 'Log']) await this.cdp(`${domain}.enable`)
  }

  private heard(method: string, params: unknown) {
    this.chatter += 1
    if (this.chatter > CHATTER_MAX) {
      // Убить страницу - единственный способ её остановить: закрытое окно ещё секунды досылало бы очередь.
      if (!this.isGone) {
        this.gone('the page writes to the console without end: look for a loop')
        this.contents.forcefullyCrashRenderer()
      }

      return
    }
    if (method === 'Runtime.exceptionThrown') {
      const { exceptionDetails } = params as CdpException
      add(
        this.problems,
        `script error: ${quiet(exceptionDetails.exception?.description ?? exceptionDetails.text)}`,
      )
    } else if (method === 'Runtime.consoleAPICalled') {
      const { type, args } = params as CdpConsole
      if (type === 'error') {
        const said = args.map(saidIn).join(' ')
        add(this.notes, `console.error: ${quiet(said)}`)
      }
    } else if (method === 'Log.entryAdded') {
      const { entry } = params as CdpLog
      // Отказ CSP - холст полез в сеть: у человека на этом месте будет пусто.
      if (entry.level === 'error' && entry.source === 'security')
        add(this.problems, `a canvas has no network and opens no windows: ${quiet(entry.text)}`)
    }
  }

  private async open(width: number, height: number, hash: string) {
    await this.cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    })
    // Тот же адрес с другим # страницу не перезагружает, поэтому у каждого захода он свой.
    const url = `${this.base}index.html?${width}x${height}${hash ? `#${encodeURI(hash)}` : ''}`
    await this.contents.loadURL(url)
    await this.probe(PROBES.settle)
  }

  private async shoot(ask: LabAsk, width: number, pageHeight: number) {
    const view = heightFor(width)
    if (ask.clicks.length > 0 || ask.hover) {
      for (const selector of ask.clicks) await this.press(selector)
      if (ask.hover) await this.point(ask.hover)
      await this.probe(PROBES.settle)
      // После нажатий важно то, что видит человек: открытое меню, окно поверх страницы.
      this.shots.push({ width, height: view, from: 0, jpeg: await this.capture() })

      return
    }
    const from = Math.min(ask.from, Math.max(0, pageHeight - view))
    const height = Math.min(SHOT_HEIGHT, Math.max(view, pageHeight) - from)
    const clip = { x: 0, y: from, width, height, scale: 1 }
    this.shots.push({ width, height, from, jpeg: await this.capture(clip) })
  }

  private async cover(hash: string): Promise<Buffer | null> {
    if (this.problems.size > 0) return null
    await this.open(COVER.width, COVER.height, hash)

    return this.capture({ x: 0, y: 0, ...COVER })
  }

  private async capture(clip?: object): Promise<Buffer> {
    const { data } = await this.cdp<{ data: string }>('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 82,
      ...(clip && { clip, captureBeyondViewport: true }),
    })

    return Buffer.from(data, 'base64')
  }

  private async point(selector: string): Promise<{ x: number; y: number }> {
    const spot = await this.probe<{ x: number; y: number } | null>(PROBES.pointOf(selector))
    if (!spot) throw new NoElement(selector)
    await this.mouse('mouseMoved', spot)

    return spot
  }

  private async press(selector: string) {
    const spot = await this.point(selector)
    const button = { button: 'left', clickCount: 1 }
    await this.mouse('mousePressed', { ...spot, ...button })
    await this.mouse('mouseReleased', { ...spot, ...button })
    await this.probe(PROBES.settle)
  }

  private mouse(type: string, params: object) {
    return this.cdp('Input.dispatchMouseEvent', { type, ...params })
  }

  /** Выражение в своём мире страницы: ответ чужой, но функции, которыми он получен, - наши. */
  private async probe<Value>(expression: string): Promise<Value> {
    const { frameTree } = await this.cdp<{ frameTree: { frame: { id: string } } }>(
      'Page.getFrameTree',
    )
    const { executionContextId } = await this.cdp<{ executionContextId: number }>(
      'Page.createIsolatedWorld',
      { frameId: frameTree.frame.id, worldName: 'aw-lab' },
    )
    const { result } = await this.cdp<{ result: { value: Value } }>('Runtime.evaluate', {
      expression,
      contextId: executionContextId,
      awaitPromise: true,
      returnByValue: true,
    })

    return result.value
  }

  /** То же с умершей страницей: команда ей - это падение IDE со всеми её разговорами, поэтому не отправляем. */
  private cdp<Answer = void>(method: string, params: object = {}): Promise<Answer> {
    if (this.isGone || this.contents.isDestroyed() || this.contents.isCrashed())
      return Promise.reject(new Error('Страницы черновика больше нет'))

    return this.contents.debugger.sendCommand(method, params) as Promise<Answer>
  }
}

/** Агент просил нажать на то, чего на странице нет. */
export class NoElement extends Error {
  constructor(selector: string) {
    super(`there is nothing to press at ${selector}`)
  }
}
