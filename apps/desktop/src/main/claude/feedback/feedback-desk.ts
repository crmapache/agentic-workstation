import type { FeedItem } from '@shared/claude-feed'
import type {
  FeedbackLink,
  FeedbackState,
  FeedbackOutcome,
  FeedbackSendRequest,
} from '@shared/claude-feedback'
import { FEEDBACK_LINKS } from '@shared/claude-feedback'

import type { ClaudeCli } from '../cli/cli-locator'
import { scrubText, diagnostics, noteDiagnostic } from './diagnostics-log'
import { FeedbackAttachments } from './feedback-attachments'
import type { SystemFacts } from './feedback-environment'
import { readCliVersion, environmentLines } from './feedback-environment'
import { buildFeedbackReport } from './feedback-report'
import type { FeedbackHttpRequest } from './feedback-request'
import {
  failureOf,
  feedbackTarget,
  describeFailure,
  buildFeedbackRequest,
} from './feedback-request'

/** Что столу обратной связи нужно снаружи: диалог, лента, настройки, сеть, браузер. */
export type FeedbackDeskHost = {
  /** Системный выбор файлов; отмена - пустой список. */
  pickFiles: () => Promise<string[]>
  /** Лента разговора; разговора нет - ошибка, отчёт скажет «нечего». */
  feedItems: (conversationId: string) => Promise<FeedItem[]>
  rememberEmail: (email: string) => void
  locateCli: () => Promise<ClaudeCli | null>
  system: SystemFacts
  /** Отправить готовый запрос; ответ - код статуса, нет ответа - исключение. */
  post: (request: FeedbackHttpRequest) => Promise<number>
  openExternal: (url: string) => boolean
  env: Readonly<Record<string, string | undefined>>
}

/**
 * Сторона главного процесса у экрана Feedback: выбранные файлы, отчёт и единственный
 * запрос, который уходит с машины. Отчёт строится в одном месте - и для предпросмотра, и
 * для отправки: иначе предпросмотр однажды показал бы не то, что уехало, а он и есть всё
 * обещание экрана.
 */
export class FeedbackDesk {
  private readonly attachments = new FeedbackAttachments()
  private cliVersion: Promise<string> | null = null
  private cliKnown: string | undefined = undefined

  constructor(private readonly host: FeedbackDeskHost) {}

  /**
   * Экран открыт: файлы, выбранные раньше, - на месте. Версию CLI (это процесс) начинаем
   * узнавать сейчас: к отчёту она будет готова, и экран её не ждёт.
   */
  state(): FeedbackState {
    void this.readCliVersion()

    return { attachments: this.attachments.list(), note: null }
  }

  async attach(): Promise<FeedbackState> {
    if (this.attachments.isFull) return this.state()

    const note = await this.attachments.add(await this.host.pickFiles())

    return { attachments: this.attachments.list(), note }
  }

  detach(id: string): FeedbackState {
    this.attachments.remove(id)

    return this.state()
  }

  /** Отчёт заново при каждом открытии: вчерашний выдавал бы себя за то, что сломалось сейчас. */
  async report(conversationId: string | null): Promise<string> {
    return this.reportFor(conversationId, await this.environment())
  }

  /**
   * Отправить. Почта запоминается до запроса: её написал человек, и работала ли сеть, к
   * этому отношения не имеет. Отчёт - только у бага: у идеи и привета нет момента, о
   * котором ему рассказывать, и окну тут не верим.
   */
  async send(request: FeedbackSendRequest): Promise<FeedbackOutcome> {
    this.host.rememberEmail(request.email)

    const environment = await this.environment()
    const withReport = request.logs && request.kind === 'bug'
    const report = withReport ? await this.reportFor(request.conversationId, environment) : null
    const { files, left } = await this.attachments.outgoing()
    const { kind, text, email } = request
    const http = await buildFeedbackRequest(
      { kind, text, email, environment: environment.join(' · '), report, files },
      feedbackTarget(this.host.env),
    )
    let status: number

    try {
      status = await this.host.post(http)
    } catch (error) {
      console.warn('[feedback] отзыв не ушёл:', describeFailure(error))
      noteDiagnostic('feedback', 'not sent: no answer from the service')

      return { sent: false, failure: 'network', status: null, state: this.state() }
    }

    const failure = failureOf(status)

    if (failure) {
      noteDiagnostic('feedback', `not sent: the service answered ${status}`)

      return { sent: false, failure, status, state: this.state() }
    }

    noteDiagnostic('feedback', `sent, ${files.length} files, ${left.length} left behind`)
    // Список уходит с письмом: иначе следующее молча повезло бы вложения этого.
    this.attachments.clear()

    return { sent: true, left, state: this.state() }
  }

  /** Страница сердечка или карточки автора - только из своего списка адресов. */
  openLink(link: FeedbackLink): boolean {
    return this.host.openExternal(FEEDBACK_LINKS[link])
  }

  private async reportFor(conversationId: string | null, environment: string[]): Promise<string> {
    const items = conversationId
      ? await this.host.feedItems(conversationId).catch(() => null)
      : null

    return buildFeedbackReport({ environment, items, events: diagnostics.tail(), scrub: scrubText })
  }

  private async environment(): Promise<string[]> {
    await this.readCliVersion()

    return environmentLines(this.host.system, this.cliKnown)
  }

  /** Один раз за жизнь IDE: версия не меняется, а процесс на каждое открытие экрана - лишний. */
  private readCliVersion(): Promise<string> {
    this.cliVersion ??= this.host
      .locateCli()
      .then(readCliVersion)
      .catch(() => '')
      .then((version) => {
        this.cliKnown = version

        return version
      })

    return this.cliVersion
  }
}
