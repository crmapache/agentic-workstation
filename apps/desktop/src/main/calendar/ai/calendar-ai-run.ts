import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

import type { ScreenFallback, CalendarFailure } from '@shared/calendar'
import { CALENDAR_AI_PROVIDERS } from '@shared/calendar'
import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderId } from '@shared/providers'

import type { SourceResult } from '../calendar-snapshot'
import type { AiSource } from '../calendar-sync'
import type { SyncWindow } from '../calendar-window'
import { aiWindow } from '../calendar-window'
import type { CalendarConnectors } from '../../connectors/calendar-access'
import type { ScenarioProvider } from '../../providers/scenario-provider'
import type { LaunchGrant } from '../../connectors/gateway/launches'
import { askRunnerCalendar } from './calendar-ai-ask'
import { calendarBrief } from './calendar-ai-brief'
import type { BriefWay } from './calendar-ai-brief'
import {
  SCREEN_MS,
  BROWSER_MS,
  screenGrant,
  browserGrant,
  isScreenWorthy,
  BROWSER_SIGN_IN_MS,
} from './calendar-ai-grant'
import type { SignInEntry } from './calendar-ai-grant'
import { parseCalendarAnswer } from './calendar-ai-parse'
import { SignInNotice } from './calendar-sign-in'
import type { CalendarNotices } from './calendar-sign-in'

export type CalendarAiDeps = {
  connectors: CalendarConnectors
  /** Компьютер: держит ли его другой разговор и есть ли разрешения. */
  computer: { holding: () => string | null; ready: () => boolean }
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  dataDir: string
  now: () => number
  machineZone: () => string
  /** Пояс, в котором источник прочитан в прошлый раз; ещё не читан - null. */
  knownZone: (sourceId: string) => string | null
  /** Общая запись входа хранилища по id, без значений; нет её или это не вход - null. */
  signIns: (id: string) => SignInEntry | null
  /** Человек отошёл от компьютера (давно не трогал, экран не заперт): экран можно брать. */
  away: () => boolean
  /** Не дать дисплею уснуть, пока ИИ читает экран; ответ - отпустить. */
  keepAwake: () => () => void
  /** Карточки IDE: «ИИ входит в календарь». */
  notices: CalendarNotices
  /** Кому можно читать календарь; по умолчанию - прошедшим проверку (CALENDAR_AI_PROVIDERS). */
  providers?: readonly ProviderId[]
}

/**
 * Как читать (ADR 0177): браузер - да или нет; экран - сразу (кнопка человека), только если
 * человек отошёл (утро и его ожидание) или никогда (просьба ИИ из разговора).
 */
export type AiReadPlan = { browser: boolean; screen: 'now' | 'away' | 'never' }

/**
 * Итог чтения: result - прочитанное или причина (null - не пробовали ничего); screenLeft - экран
 * не брали, потому что человек за компьютером, - прочитать его, когда отойдёт.
 */
export type AiRead = { result: SourceResult | null; screenLeft: boolean }

/** Ответ одного провайдера; next - он сам не смог (нет CLI, сбой), пора спросить следующего. */
type Attempt = { result: SourceResult; next: boolean }

/** Что нужно одному прогону: допуск шлюза, путь для промпта и срок. */
type Run = { grant: LaunchGrant; way: BriefWay; timeoutMs: number }

const fail = (failure: CalendarFailure): SourceResult => ({ ok: false, failure })

const failed = (failure: CalendarFailure, next = false): Attempt => ({
  result: fail(failure),
  next,
})

/** Статус и пояснение из ответа модели - для журнала. */
const noteOf = (output: unknown): string =>
  typeof output === 'object' && output !== null
    ? `${String((output as Record<string, unknown>)['status'])}: ${String((output as Record<string, unknown>)['note'])}`
    : String(output)

/**
 * Чтение календаря ИИ (ADR 0114, 0177): разовый прогон провайдера со схемой ответа, только с
 * выбранным коннектором через допуск шлюза, в своей папке. Источник в браузере читается
 * страницей (и входит записью хранилища, если человек её выбрал), не вышло - экраном, если у
 * источника есть запасной путь и план его пускает. Провайдеры - цепочкой источника: не ответил
 * (нет CLI, сбой) - следующий; страница сказала «нужен вход» - это ответ. Вкладки разговора
 * закрываются сразу после ответа (end), а не через десять минут ожидания.
 */
export class CalendarAiReader {
  /** Идущие прогоны по разговору: Stop в капсуле Computer гасит и их. */
  private readonly active = new Map<string, AbortController>()

  constructor(private readonly deps: CalendarAiDeps) {}

  /** Stop в капсуле Computer: разговор чтения календаря гаснет. */
  stop(conversationId: string): void {
    this.active.get(conversationId)?.abort()
  }

  async read(source: AiSource, plan: AiReadPlan, signal: AbortSignal): Promise<AiRead> {
    if (source.kind === 'ai-screen') {
      const place = { connectorId: source.connectorId, app: source.app }

      return this.viaScreen(source, place, false, plan.screen, null, signal)
    }

    const first = plan.browser ? await this.viaBrowser(source, signal) : null

    if (!source.screen || first?.ok || (first && !isScreenWorthy(first.failure))) {
      return { result: first, screenLeft: false }
    }

    return this.viaScreen(source, source.screen, true, plan.screen, first, signal)
  }

  private async viaBrowser(
    source: Extract<AiSource, { kind: 'ai-browser' }>,
    signal: AbortSignal,
  ): Promise<SourceResult> {
    const connector = this.deps.connectors.connector(source.connectorId, ['browser'])

    if (typeof connector === 'string') return fail(connector)

    const entry = source.signIn ? this.deps.signIns(source.signIn) : null

    if (source.signIn && !entry) return fail('sign-in-entry-missing')

    const notice = entry && new SignInNotice(this.deps.notices, source, entry.title)
    const grant = browserGrant(
      source,
      connector.serverName,
      entry && {
        entry,
        pin: { who: `Calendar · ${source.name}`, typed: () => notice?.show() },
      },
    )
    const signIn = entry && { id: entry.id, title: entry.title, hasTotp: entry.hasTotp }

    try {
      return await this.chain(
        source,
        {
          grant,
          way: { kind: 'browser', signIn },
          timeoutMs: entry ? BROWSER_SIGN_IN_MS : BROWSER_MS,
        },
        signal,
      )
    } finally {
      notice?.close()
    }
  }

  /**
   * Экран: приложение источника или запасной путь источника в браузере. «Когда отойдёт» - не
   * брать мышь у человека за компьютером и не толкаться с разговором, который держит компьютер:
   * экран остаётся на потом, а причиной - то, что сказал браузер.
   */
  private async viaScreen(
    source: AiSource,
    place: ScreenFallback,
    fallback: boolean,
    when: AiReadPlan['screen'],
    before: SourceResult | null,
    signal: AbortSignal,
  ): Promise<AiRead> {
    if (when === 'never') return { result: before, screenLeft: false }

    const connector = this.deps.connectors.connector(place.connectorId, ['computer'])

    if (typeof connector === 'string') return { result: fail(connector), screenLeft: false }
    if (!this.deps.computer.ready()) return { result: fail('computer-denied'), screenLeft: false }

    const busy = this.deps.computer.holding() !== null

    if (when === 'away' && (busy || !this.deps.away())) return { result: before, screenLeft: true }
    if (busy) return { result: fail('computer-busy'), screenLeft: false }

    const release = this.deps.keepAwake()

    try {
      const run = {
        grant: screenGrant(connector.serverName),
        way: { kind: 'screen' as const, app: place.app, fallback },
        timeoutMs: SCREEN_MS,
      }

      return { result: await this.chain(source, run, signal), screenLeft: false }
    } finally {
      release()
    }
  }

  /** Цепочка провайдеров источника на один путь чтения. */
  private async chain(source: AiSource, run: Run, signal: AbortSignal): Promise<SourceResult> {
    const allowed = this.deps.providers ?? CALENDAR_AI_PROVIDERS
    const chain = source.ai.filter((choice) => allowed.includes(choice.provider))
    const window = aiWindow(this.deps.now(), source.weeksAhead)
    let last: CalendarFailure = chain.length ? 'provider-missing' : 'provider-unsupported'

    for (const choice of chain) {
      const attempt = await this.attempt(source, choice, run, window, signal)

      if (!attempt.next) return attempt.result
      if (!attempt.result.ok) last = attempt.result.failure
    }

    return fail(last)
  }

  private async attempt(
    source: AiSource,
    choice: AiChoice,
    run: Run,
    window: SyncWindow,
    signal: AbortSignal,
  ): Promise<Attempt> {
    // Имя папки - имя сессии в окне расширения Chrome: «Calendar».
    const workDir = join(this.deps.dataDir, 'calendar', 'Calendar')
    const conversationId = `calendar:${source.id}:${randomUUID()}`
    const controller = new AbortController()
    const stop = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(run.timeoutMs)])
    const prompt = calendarBrief(source, run.way, window, this.deps.now(), this.deps.machineZone())
    // Допуск - ключом в памяти: исполнитель берёт серверы, как умеет его CLI (у Claude Code -
    // своим файлом конфига на время вопроса, claude-ask.ts).
    const launch = this.deps.connectors.gateway.openGrantedInMemory(workDir, run.grant)

    if (!launch) return failed('connector-off')

    launch.own({ conversationId, workDir, provider: choice.provider })
    this.active.set(conversationId, controller)

    try {
      const ask = { choice, prompt, cwd: workDir, timeoutMs: run.timeoutMs, signal: stop }
      const answer = await askRunnerCalendar(this.deps.runners, ask, launch)

      if (signal.aborted || controller.signal.aborted) return failed('cancelled')
      if ('error' in answer) {
        return failed(
          stop.aborted ? 'timeout' : answer.missing ? 'provider-missing' : 'ai-failed',
          true,
        )
      }

      const result = parseCalendarAnswer(answer.output, source.id, window, {
        fixed: source.timeZone,
        known: this.deps.knownZone(source.id),
        machine: this.deps.machineZone(),
      })

      // Отказ страницы или ответа - словами модели в журнал: окну хватает кода причины.
      if (!result.ok) console.warn('[calendar] ИИ не прочитал календарь:', noteOf(answer.output))

      return { result, next: false }
    } finally {
      this.active.delete(conversationId)
      launch.end()
      launch.release()
    }
  }
}
