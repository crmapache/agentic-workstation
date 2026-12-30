import { randomUUID } from 'node:crypto'

import { session, BrowserWindow } from 'electron'
import type { Session } from 'electron'

import { CANVAS_HOST, PAGE_SCHEME } from '@shared/artifacts'

import { markOverlay } from '../window/overlay-windows'
import { answerCanvas } from './canvas-pages'
import { quiet, LabVisit, NoElement } from './canvas-visit'
import type { Draft, LabAsk, LabReport } from './canvas-visit'
import { refuse, plainPath } from './page-reply'

/** Память этого раздела живёт до выхода IDE: от настоящего окна черновик отделён совсем. */
const PARTITION = 'aw-canvas-lab'
/** На этом месте в адресе у сохранённого холста стоит версия. */
const DRAFT = 'draft'
/** Прокси, которого нет: соединения, которых не видит CSP, черновик не откроет. */
const NOWHERE = 'socks5://127.0.0.1:9'
/** Вся проверка: дальше страница зациклилась, и окно закрывается вместе с ней. */
const DEADLINE_MS = 20_000
/** Сколько ждать события о смерти страницы, когда команда ей уже отказала. */
const GONE_MS = 300
/** Пропавших файлов бывает и бесконечно: страница просит их в цикле. */
const MISSING_MAX = 40

/**
 * Проверка черновика холста (ADR 0315): невидимое окно открывает те же байты, что потом сохранятся, меряет
 * их и снимает. Окно без сети, без IPC и со своей памятью; живёт одну проверку. Проверки идут по одной: каждая -
 * отдельный процесс Chromium.
 */
export class CanvasLab {
  private readonly drafts = new Map<string, Draft>()
  private ready: Promise<Session> | null = null
  private queue: Promise<unknown> = Promise.resolve()

  /** root - папка сборки кита: из неё черновик берёт мост. */
  constructor(private readonly root: string) {}

  check(ask: LabAsk): Promise<LabReport> {
    const work = this.queue.then(() => this.run(ask))
    this.queue = work.catch(() => undefined)

    return work
  }

  private async run(ask: LabAsk): Promise<LabReport> {
    this.ready ??= this.openSession()
    const lab = await this.ready
    const id = randomUUID()
    const draft: Draft = {
      files: new Map(ask.files.map(({ path, bytes }) => [path, bytes])),
      missing: new Set(),
    }
    this.drafts.set(id, draft)
    const window = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      skipTaskbar: true,
      webPreferences: {
        session: lab,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        spellcheck: false,
      },
    })
    markOverlay(window)
    const visit = new LabVisit(
      window.webContents,
      draft,
      `${PAGE_SCHEME}://${CANVAS_HOST}${id}/${DRAFT}/`,
    )
    let timer: ReturnType<typeof setTimeout> | undefined

    try {
      const late = new Promise<LabReport>((done) => {
        timer = setTimeout(
          () =>
            done(
              visit.broken(
                `the page did not finish in ${DEADLINE_MS / 1000} seconds: look for an endless loop`,
              ),
            ),
          DEADLINE_MS,
        )
      })
      const work = visit.report(ask).catch(async (error: unknown) => {
        if (error instanceof NoElement) throw error
        // Упавшая страница отказывает раньше, чем приходит событие о ней: причину скажет оно.
        await new Promise((done) => setTimeout(done, GONE_MS))

        return visit.broken(
          `the page did not open: ${quiet(error instanceof Error ? error.message : '')}`,
        )
      })
      // Окно закрыли по сроку - нажимать уже не на чем, и отказ ждать некому.
      work.catch(() => undefined)

      return await Promise.race([work, late, visit.crashed])
    } finally {
      clearTimeout(timer)
      this.drafts.delete(id)
      if (!window.isDestroyed()) window.destroy()
    }
  }

  private async openSession(): Promise<Session> {
    const lab = session.fromPartition(PARTITION)
    lab.protocol.handle(PAGE_SCHEME, (request) => this.answer(request))
    lab.setPermissionRequestHandler((_contents, _permission, done) => done(false))
    lab.setPermissionCheckHandler(() => false)
    lab.on('will-download', (event) => event.preventDefault())
    await lab.setProxy({
      mode: 'fixed_servers',
      proxyRules: NOWHERE,
      proxyBypassRules: '<-loopback>',
    })

    return lab
  }

  private answer(request: Request): Promise<Response> {
    const { hostname, pathname } = new URL(request.url)
    const draft = this.drafts.get(hostname.slice(CANVAS_HOST.length))
    const [, root, ...parts] = pathname.split('/')
    const asked = plainPath(parts)
    if (!draft || asked === null) return Promise.resolve(refuse(404))
    const miss = (path: string) => {
      // Значок вкладки браузер просит сам, у страницы его может и не быть.
      const isAsked = !/(^|\/)favicon\.ico$/.test(path)
      if (isAsked && draft.missing.size < MISSING_MAX) draft.missing.add(path.slice(0, 300))
    }
    if (root !== DRAFT) {
      // У сохранённого холста на этом месте версия: путь от корня там не откроется, и здесь не должен.
      miss(pathname)

      return Promise.resolve(refuse(404))
    }

    return answerCanvas({
      path: asked,
      base: `/${DRAFT}/`,
      range: null,
      root: this.root,
      file: (path) => {
        const bytes = draft.files.get(path)
        if (!bytes) miss(path)

        return Promise.resolve(bytes ? { bytes } : null)
      },
    })
  }
}
