import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

import type { ImageAttachment } from '@shared/claude'
import type { SettingSources } from '@shared/claude-prefs'
import type { RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type { ScenariosView, ScenarioRunControl } from '@shared/claude-scenario-view'
import type { ScenarioCode, ScenarioScope } from '@shared/claude-scenarios'

import type { ClaudeCli } from '../cli/cli-locator'
import { CliProcess } from '../cli/cli-process'
import { CLI_ENV_OVERRIDES } from '../cli/cli.constants'
import type { Environment } from '../cli/shell-env'
import { transcriptDirs } from '../history/transcript-paths'
import { launchRun } from './desk-launch'
import { stepQueue as stepTheQueue } from './desk-queue'
import { scenarioArgs, transcriptIn } from './scenario-launch'
import { markOf } from './scenario-marks'
import type { EngineHost, EngineAccounts } from './engine/engine-core'
import type { ScenarioEngine } from './engine/scenario-engine'
import type { SessionSpawn } from './engine/scenario-session'
import { HiddenBook } from './store/hidden-book'
import { LockedFile, projectKey } from './store/locked-file'
import { QueueStore } from './store/queue-store'
import { RunStore } from './store/run-store'
import { summarise } from './store/run-summary'
import { ScenarioStore } from './store/scenario-store'
import { ScheduleStore } from './store/schedule-store'

/** Как часто смотреть на идущие прогоны и сколько ждать, чтобы писать и рассылать. */
const REDRAW_MS = 250
const LIVE_MS = 1_000
const WRITE_MS = 2_000
/** Живой прогон пишется хотя бы так часто: момент записи закрывает брошенный прогон. */
const VOUCH_MS = 30_000

export type DeskHost = {
  projectPath: string
  dataDir: string
  claudeHome: () => Promise<string>
  /** CLI без аккаунта: окружение аккаунта прогона дописывает envFor. */
  cli: () => Promise<ClaudeCli | null>
  isTrusted: () => Promise<boolean>
  /** Окружение CLI для аккаунта; null - аккаунта больше нет. */
  envFor: (accountId: string, base: Environment) => Environment | null
  defaults: () => { model: string; effort: string }
  settingSources: () => SettingSources
  accounts: EngineAccounts
  onView: (view: ScenariosView) => void
  onLive: (runs: RunSummary[]) => void
  onRun: (run: ScenarioRun) => void
  notify: (title: string, body: string) => void
  /** Прогон, начатый рукой, открывает свою вкладку; поднятый часами или очередью - нет. */
  openTab: (runId: string) => void
  /** Свой подъём процесса вместо CLI - подделка в тестах стола. */
  spawn?: SessionSpawn | undefined
}

/** Идущий прогон и его запись на диск. */
export type Live = {
  engine: ScenarioEngine
  dirty: boolean
  lastWrite: number
  writing: Promise<void>
}

/**
 * Сценарии одного проекта (ScenarioDesk в ACC): полки, прогоны, очередь и часы. Сводки
 * идущих - всем и раз в секунду, запись прогона целиком - по кругу, один за удар: при пяти
 * прогонах иначе это двадцать перерисовок панели в секунду.
 */
export class ScenarioDesk {
  readonly store: ScenarioStore
  readonly runs: RunStore
  readonly queue: QueueStore
  readonly schedules: ScheduleStore
  readonly hidden: HiddenBook
  readonly live = new Map<string, Live>()
  private redraw: NodeJS.Timeout | null = null
  private lastLive = 0
  private lastSent = ''
  private swept = false
  /** Папки транскриптов проекта - для проверки «есть ли разговор на диске» без ожидания. */
  private dirs: string[] = []
  private cliNow: ClaudeCli | null = null
  /** Концы прогонов, которые ещё пишутся: выход из IDE их дожидается. */
  private readonly endings = new Set<Promise<void>>()
  private closing = false

  constructor(readonly host: DeskHost) {
    const key = projectKey(host.projectPath)
    const file = (folder: string, name: string) =>
      new LockedFile(join(host.dataDir, folder, key, name))

    this.store = new ScenarioStore(host.projectPath, host.claudeHome)
    this.runs = new RunStore(join(host.dataDir, 'scenario-runs', key))
    this.queue = new QueueStore(file('scenario-queues', 'queue.json'))
    this.schedules = new ScheduleStore(file('scenario-schedules', 'schedules.json'))
    this.hidden = new HiddenBook(file('scenario-conversations', 'conversations.json'), () =>
      this.runs.conversations(),
    )
  }

  /** Брошенные прогоны (IDE закрыли посреди работы) закрываются при открытии проекта. */
  async sweep(): Promise<void> {
    if (this.swept) return

    this.swept = true
    await this.runs.repairAbandoned(new Set(this.live.keys()))
  }

  /** Хаб: обе полки, прогоны, часы и очередь; удалённые сценарии уносят свои часы и записи. */
  async view(): Promise<ScenariosView> {
    await this.sweep()

    const project = await this.store.shelf('project')
    const user = await this.store.shelf('user')
    const hours = await this.schedules.keepOnly(project, user)
    const queue = await this.queue.keepOnly(project, user)

    return {
      scenarios: [...(project ?? []), ...(user ?? [])],
      runs: await this.runs.summaries(),
      schedules: hours ?? [],
      schedulesUnread: hours === null,
      queue: queue ?? {
        waiting: [],
        runId: '',
        runName: '',
        raisedAt: 0,
        held: false,
        heldWhy: '',
        heldName: '',
      },
      queueUnread: queue === null,
      canShare: await this.store.canShare(),
    }
  }

  /** Разослать хаб заново - после всего, что меняет полки, прогоны, часы или очередь. */
  sendView(): void {
    void this.view()
      .then((view) => this.host.onView(view))
      .catch((error: unknown) => console.warn('[scenarios] хаб не собрался:', error))
  }

  liveRuns(): RunSummary[] {
    return [...this.live.values()].map((holder) => summarise(holder.engine.run))
  }

  sendLive(): void {
    this.lastLive = Date.now()
    this.host.onLive(this.liveRuns())
  }

  /** CLI и папки транскриптов - один раз на запуск: движку они нужны без ожидания. */
  async prepare(): Promise<ScenarioCode | null> {
    this.cliNow = await this.host.cli()

    if (!this.cliNow) return 'noClaude'
    if (!(await this.host.isTrusted())) return 'untrusted'

    this.dirs = await transcriptDirs(this.host.projectPath).catch(() => [])

    return null
  }

  /** Что движку нужно от IDE, на прогон. */
  engineHost(runId: string): EngineHost {
    return {
      projectPath: this.host.projectPath,
      spawn: (spec, wires) => {
        if (this.host.spawn) return this.host.spawn(spec, wires)

        const cli = this.cliNow
        const env = cli && this.host.envFor(spec.accountId, cli.env)

        if (!cli || !env) return null

        return new CliProcess(
          {
            binary: cli.binary,
            args: scenarioArgs(spec, cli.features, this.host.settingSources()),
            cwd: this.host.projectPath,
            env: { ...env, ...CLI_ENV_OVERRIDES },
          },
          wires,
        )
      },
      onDisk: (sessionId) => transcriptIn(this.dirs, sessionId) !== null,
      transcriptPath: (sessionId) => transcriptIn(this.dirs, sessionId),
      newSessionId: () => randomUUID(),
      defaults: this.host.defaults,
      accounts: this.host.accounts,
      onChange: () => {
        const holder = this.live.get(runId)

        if (holder) holder.dirty = true
      },
      onFinished: (run) => {
        const ending = this.ended(run)

        this.endings.add(ending)
        void ending.finally(() => this.endings.delete(ending))
      },
      notify: (body) => {
        const run = this.live.get(runId)?.engine.run

        if (run) this.host.notify(markOf(run, this.liveRuns()), body)
      },
      noteConversation: (id) => void this.hidden.note(id),
    }
  }

  /** Записать прогон - по очереди: запись «идёт» не должна лечь поверх записи конца. */
  keep(runId: string, run: ScenarioRun, now = Date.now()): Promise<void> {
    const holder = this.live.get(runId)
    const write = () => this.runs.keep(run, now)

    if (!holder) return write()

    holder.writing = holder.writing.then(write)

    return holder.writing
  }

  claim(runId: string, engine: ScenarioEngine): Live {
    const holder: Live = { engine, dirty: false, lastWrite: Date.now(), writing: Promise.resolve() }

    this.live.set(runId, holder)
    this.redraw ??= setInterval(() => this.pulse(), REDRAW_MS)

    return holder
  }

  release(runId: string): void {
    this.live.delete(runId)

    if (this.live.size === 0 && this.redraw) {
      clearInterval(this.redraw)
      this.redraw = null
    }
  }

  /** Прогон кончился, как бы ни кончился: запись, уведомление, хаб и следующий ход очереди. */
  async ended(run: ScenarioRun): Promise<void> {
    const holder = this.live.get(run.id)
    const said = markOf(run, this.liveRuns())

    await this.keep(run.id, run)
    await holder?.writing
    this.release(run.id)
    this.host.onRun(run)
    this.sendLive()

    // IDE закрывается: прогоны пишутся остановленными молча, очередь не поднимает следующий.
    if (this.closing) return

    this.host.notify(said, endingOf(run))
    this.sendView()
    await stepTheQueue(this)
  }

  /** Запустить сейчас; рукой за столом - открыть вкладку (с телефона - нет: человек не здесь). */
  async start(id: string, scope: ScenarioScope, inputs: Record<string, string>, openTab = true) {
    const runId = randomUUID().replaceAll('-', '').slice(0, 16)
    const refusal = await launchRun(this, { id, scope, inputs, from: '', runId })

    if (refusal) return { ok: false as const, code: refusal }

    if (openTab) this.host.openTab(runId)

    return { ok: true as const, runId }
  }

  control(runId: string, action: ScenarioRunControl): void {
    const engine = this.live.get(runId)?.engine

    if (action === 'pause') engine?.pause()
    else if (action === 'resume') engine?.resume()
    else engine?.stop()
  }

  answer(runId: string, allow: boolean, text: string): void {
    this.live.get(runId)?.engine.answer(allow, text)
  }

  tell(runId: string, text: string, images: readonly ImageAttachment[], tokens: unknown): boolean {
    return this.live.get(runId)?.engine.tell(text, images, tokens) ?? false
  }

  follow(to: string): void {
    for (const holder of this.live.values()) holder.engine.follow(to)
  }

  async run(runId: string): Promise<ScenarioRun | null> {
    return this.live.get(runId)?.engine.run ?? (await this.runs.read(runId))
  }

  async deleteRun(runId: string): Promise<ScenarioCode | null> {
    if (this.live.has(runId)) return 'runBusy'

    await this.runs.delete(runId)
    this.sendView()

    return null
  }

  async starRun(runId: string, starred: boolean): Promise<ScenarioCode | null> {
    if (this.live.has(runId)) return 'runBusy'
    if (!(await this.runs.star(runId, starred))) return 'runGone'

    this.sendView()

    return null
  }

  /** Выход из IDE: идущие прогоны останавливаются (их можно подхватить) и дописываются. */
  async shutdown(): Promise<void> {
    this.closing = true

    for (const holder of [...this.live.values()]) holder.engine.stop()

    await Promise.all([...this.endings])
  }

  /** Стол закрывается: новых прогонов он не поднимает. */
  get isClosing(): boolean {
    return this.closing
  }

  /** Удар сердца: сводки раз в секунду, записи на диск, полная запись - одному прогону. */
  private pulse() {
    const now = Date.now()
    const holders = [...this.live.entries()].sort(([left], [right]) => left.localeCompare(right))

    if (holders.length === 0) return
    if (now - this.lastLive >= LIVE_MS) this.sendLive()

    for (const [runId, holder] of holders) {
      if (now - holder.lastWrite >= (holder.dirty ? WRITE_MS : VOUCH_MS)) {
        holder.lastWrite = now
        void this.keep(runId, holder.engine.run, now)
      }
    }

    const from = Math.max(
      0,
      holders.findIndex(([runId]) => runId > this.lastSent),
    )

    for (let step = 0; step < holders.length; step += 1) {
      const [runId, holder] = holders[(from + step) % holders.length] ?? []

      if (!runId || !holder?.dirty) continue

      holder.dirty = false
      this.lastSent = runId
      this.host.onRun(holder.engine.run)

      return
    }
  }
}

/** Как кончился - словами уведомления (IDE говорит по-английски). */
const endingOf = (run: ScenarioRun): string => {
  if (run.state === 'done') return 'finished'
  if (run.state === 'stopped') return 'stopped'

  return run.error || 'stopped on a failure'
}
