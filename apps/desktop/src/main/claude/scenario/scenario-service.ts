import type { ClaudeState, ImageAttachment } from '@shared/claude'
import type { RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type {
  StepLogPage,
  ScenariosView,
  ScenarioRunControl,
  ScenarioHourRequest,
  ScenarioQueueAction,
  ScenarioSaveOutcome,
  ScenarioDraftOutcome,
  ScenarioStartOutcome,
} from '@shared/claude-scenario-view'
import type { Scenario, ScenarioCode, ScenarioOutcome } from '@shared/claude-scenarios'

import type { ClaudeService } from '../claude-service'
import { claudeHome } from '../history/transcript-paths'
import { tickHours, scheduleHour, unscheduleHour } from './desk-hours'
import { carryOnRun } from './desk-launch'
import { enqueue, editQueue, stepQueue } from './desk-queue'
import { releaseHead } from './released-heads'
import { scenarioEnv, scenarioAccounts } from './scenario-accounts'
import { ScenarioDesk } from './scenario-desk'
import { setHiddenConversations } from './scenario-hidden'
import { StepLogs } from './step-logs'
import { ScenarioAuthor } from './author/scenario-author'
import { scopeOf, parseScenario } from './store/scenario-parse'

/** Раз в полминуты: часы расписания и шаг очереди - страховка, двигаются они и сами. */
const HOURS_MS = 30_000

export type ScenarioEvents = {
  onView: (projectPath: string, view: ScenariosView) => void
  onLive: (projectPath: string, runs: RunSummary[]) => void
  onRun: (projectPath: string, run: ScenarioRun) => void
  /** Системное уведомление: прогон кончился или встал на вопросе. */
  notify: (title: string, body: string) => void
}

/** Слушатель сценариев снаружи окна - удалённый доступ: телефону те же полки, прогоны и очередь. */
export type ScenarioWatcher = Partial<Omit<ScenarioEvents, 'notify'>>

const outcome = (code: ScenarioCode | null): ScenarioOutcome =>
  code ? { ok: false, code } : { ok: true }

/**
 * Сценарии панели Claude Code во всех проектах: по столу на проект, книжка скрытых
 * разговоров для истории и поиска, автор черновиков, логи шагов. Процессы прогонов - дети IDE
 * (cli/process-group.ts): выход ждёт их, а идущие прогоны пишутся остановленными.
 */
export class ScenarioService {
  private readonly desks = new Map<string, ScenarioDesk>()
  private readonly logs = new StepLogs()
  private readonly watchers = new Set<ScenarioWatcher>()
  readonly author: ScenarioAuthor
  private readonly clock: NodeJS.Timeout
  private open: readonly string[] = []
  private followed: string

  constructor(
    private readonly claude: ClaudeService,
    private readonly dataDir: string,
    private readonly events: ScenarioEvents,
  ) {
    this.author = new ScenarioAuthor({
      cli: async () => {
        const cli = await claude.cli.locate()
        const env = cli && scenarioEnv(claude, claude.accounts.current, cli.env)

        return cli && env ? { ...cli, env } : null
      },
      home: claudeHome,
      isTrusted: (path) => claude.isTrusted(path),
      defaults: () => this.defaults(),
      settingSources: (path) => claude.settings.sourcesOf(path),
    })
    this.followed = claude.accounts.current
    setHiddenConversations((path) => this.desk(path).hidden.all())
    claude.actions.watchers.add({ onChange: () => this.followAccount() })
    this.clock = setInterval(() => void this.beat(), HOURS_MS)
    this.clock.unref()
  }

  /** Открытые проекты: их часы и очередь тикают, брошенные прогоны закрываются при открытии. */
  projectsChanged(paths: readonly string[]): void {
    this.open = paths

    for (const path of paths) void this.desk(path).sweep()
  }

  desk(projectPath: string): ScenarioDesk {
    let desk = this.desks.get(projectPath)

    if (!desk) {
      desk = new ScenarioDesk({
        projectPath,
        dataDir: this.dataDir,
        claudeHome,
        cli: () => this.claude.cli.locate(),
        isTrusted: () => this.claude.isTrusted(projectPath),
        envFor: (accountId, base) => scenarioEnv(this.claude, accountId, base),
        defaults: () => this.defaults(),
        settingSources: () => this.claude.settings.sourcesOf(projectPath),
        accounts: scenarioAccounts(this.claude),
        onView: (view) => this.emit('onView', projectPath, view),
        onLive: (runs) => this.emit('onLive', projectPath, runs),
        onRun: (run) => this.emit('onRun', projectPath, run),
        notify: this.events.notify,
        openTab: (runId) => this.claude.tabs.panels.open(projectPath, 'scenarioRun', runId),
      })
      this.desks.set(projectPath, desk)
    }

    return desk
  }

  /** Подписаться на перемены (удалённый доступ); возвращает отписку. */
  watch(watcher: ScenarioWatcher): () => void {
    this.watchers.add(watcher)

    return () => this.watchers.delete(watcher)
  }

  /** Разговоры прогонов проекта - для поиска по разговорам. */
  hiddenOf(projectPath: string): Promise<ReadonlySet<string>> {
    return this.desk(projectPath).hidden.all()
  }

  list(projectPath: string): Promise<ScenariosView> {
    return this.desk(projectPath).view()
  }

  live(projectPath: string): RunSummary[] {
    return this.desks.get(projectPath)?.liveRuns() ?? []
  }

  fetch(projectPath: string, id: string, scope: string): Promise<Scenario | null> {
    return this.desk(projectPath).store.find(id, scopeOf(scope))
  }

  async save(projectPath: string, raw: unknown, scope: string): Promise<ScenarioSaveOutcome> {
    const shelf = scopeOf(scope)
    const scenario = parseScenario(raw, shelf)

    if (!scenario) return { ok: false, code: 'scenarioBroken' }

    const desk = this.desk(projectPath)
    const stored = await desk.store.save(scenario, shelf)

    desk.sendView()

    return stored ? { ok: true, scenario: stored } : { ok: false, code: 'scenarioNotWritten' }
  }

  async delete(projectPath: string, id: string, scope: string): Promise<ScenarioOutcome> {
    const desk = this.desk(projectPath)
    const gone = await desk.store.delete(id, scopeOf(scope))

    desk.sendView()

    return outcome(gone ? null : 'scenarioNotDeleted')
  }

  async duplicate(projectPath: string, id: string, scope: string): Promise<ScenarioOutcome> {
    const desk = this.desk(projectPath)
    const copy = await desk.store.duplicate(id, scopeOf(scope))

    desk.sendView()

    return outcome(copy ? null : 'scenarioNotWritten')
  }

  async place(projectPath: string, id: string, from: string, to: string, before: string) {
    const desk = this.desk(projectPath)
    const refusal = await desk.store.place(id, scopeOf(from), scopeOf(to), before)

    desk.sendView()

    return outcome(refusal)
  }

  draft(
    projectPath: string,
    draftId: string,
    description: string,
    scope: string,
  ): Promise<ScenarioDraftOutcome> {
    return this.author.draft(projectPath, draftId, description, scopeOf(scope))
  }

  start(
    projectPath: string,
    id: string,
    scope: string,
    inputs: Record<string, string>,
    openTab = true,
  ): Promise<ScenarioStartOutcome> {
    return this.desk(projectPath).start(id, scopeOf(scope), inputs, openTab)
  }

  async enqueue(
    projectPath: string,
    id: string,
    scope: string,
    inputs: Record<string, string>,
    afterSuccess: boolean,
  ) {
    return outcome(
      await enqueue(this.desk(projectPath), { id, scope: scopeOf(scope), inputs, afterSuccess }),
    )
  }

  async queue(projectPath: string, action: ScenarioQueueAction): Promise<ScenarioOutcome> {
    return outcome(await editQueue(this.desk(projectPath), action))
  }

  async schedule(projectPath: string, hour: ScenarioHourRequest): Promise<ScenarioOutcome> {
    return outcome(await scheduleHour(this.desk(projectPath), hour))
  }

  async unschedule(projectPath: string, scheduleId: string): Promise<ScenarioOutcome> {
    return outcome(await unscheduleHour(this.desk(projectPath), scheduleId))
  }

  control(projectPath: string, runId: string, action: ScenarioRunControl): void {
    this.desks.get(projectPath)?.control(runId, action)
  }

  async carryOn(projectPath: string, runId: string): Promise<ScenarioOutcome> {
    return outcome(await carryOnRun(this.desk(projectPath), runId))
  }

  answer(projectPath: string, runId: string, allow: boolean, text: string): void {
    this.desks.get(projectPath)?.answer(runId, allow, text)
  }

  tell(
    projectPath: string,
    runId: string,
    text: string,
    images: ImageAttachment[],
    tokens: unknown,
  ) {
    const told = this.desks.get(projectPath)?.tell(runId, text, images, tokens) ?? false

    return outcome(told ? null : 'runOver')
  }

  run(projectPath: string, runId: string): Promise<ScenarioRun | null> {
    return this.desk(projectPath).run(runId)
  }

  async deleteRun(projectPath: string, runId: string): Promise<ScenarioOutcome> {
    const refusal = await this.desk(projectPath).deleteRun(runId)

    if (!refusal) this.claude.tabs.panels.close(projectPath, `panel:scenarioRun:${runId}`)

    return outcome(refusal)
  }

  async starRun(projectPath: string, runId: string, starred: boolean): Promise<ScenarioOutcome> {
    return outcome(await this.desk(projectPath).starRun(runId, starred))
  }

  /** Лог шага: его разговор, только если он и правда этого прогона. */
  async log(
    projectPath: string,
    runId: string,
    key: string,
    conversationId: string,
    earlier: boolean,
  ): Promise<StepLogPage> {
    const run = await this.desk(projectPath).run(runId)
    const step = run?.steps.find((one) => one.key === key)

    if (!step || !conversationId || step.conversationId !== conversationId)
      return { found: false, feed: null }

    // Идущую карточку читают заново: её транскрипт растёт.
    if (step.finishedAt === 0) this.logs.forget(conversationId)

    return this.logs.page(projectPath, conversationId, earlier)
  }

  /** Вкладка хаба (runId null) или прогона. */
  openTab(projectPath: string, runId: string | null): ClaudeState {
    if (runId) this.claude.tabs.panels.open(projectPath, 'scenarioRun', runId)
    else this.claude.tabs.panels.open(projectPath, 'scenarios')

    return this.claude.getState()
  }

  /** Разговор головы - обычной вкладкой чата, с роли главного потока снятой. */
  async openChat(projectPath: string, runId: string): Promise<ClaudeState> {
    const desk = this.desk(projectPath)
    const run = await desk.run(runId)
    const head = run?.headConversationId ?? ''

    if (!head) return this.claude.getState()

    releaseHead(head)
    await desk.hidden.release(head)

    return this.claude.openHistory(projectPath, head)
  }

  /** Выход из IDE: идущие прогоны останавливаются и дописываются. */
  async shutdown(): Promise<void> {
    clearInterval(this.clock)
    await Promise.all([...this.desks.values()].map((desk) => desk.shutdown()))
  }

  /** Перемена - окну и каждому слушателю; сбой слушателя не мешает остальным. */
  private emit(kind: 'onView', projectPath: string, payload: ScenariosView): void
  private emit(kind: 'onLive', projectPath: string, payload: RunSummary[]): void
  private emit(kind: 'onRun', projectPath: string, payload: ScenarioRun): void
  private emit(kind: keyof ScenarioWatcher, projectPath: string, payload: unknown): void {
    const handlers = [this.events[kind], ...[...this.watchers].map((watcher) => watcher[kind])]

    for (const handler of handlers) {
      try {
        ;(handler as ((path: string, value: unknown) => void) | undefined)?.(projectPath, payload)
      } catch (error) {
        console.warn('[scenarios] слушатель сценариев упал:', error)
      }
    }
  }

  private defaults() {
    const prefs = this.claude.panel.newTabPrefs(this.claude.settings.prefs)

    return { model: prefs.newTabModel ?? '', effort: prefs.newTabEffort ?? '' }
  }

  /** Человек выбрал другой аккаунт: прогоны идут за ним, как вкладки. */
  private followAccount() {
    const current = this.claude.accounts.current

    if (current === this.followed) return

    this.followed = current

    for (const desk of this.desks.values()) desk.follow(current)
  }

  private async beat() {
    for (const path of this.open) {
      const desk = this.desk(path)

      try {
        await tickHours(desk)
        await stepQueue(desk)
      } catch (error) {
        console.warn('[scenarios] часы сценариев споткнулись:', error)
      }
    }
  }
}
