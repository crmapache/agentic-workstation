import { existsSync } from 'node:fs'

import type { ProviderId } from '@shared/providers'
import type {
  QueueAction,
  QueueItemText,
  ScenarioQueue,
  ScenarioStartOutcome,
  ScenarioStartRequest,
  QueuePlaceholderRequest,
} from '@shared/scenario-queues'
import type { ScenarioRun } from '@shared/scenario-runs'
import type { ScenarioCode } from '@shared/scenarios'

import type { ScenarioProvider } from '../providers/scenario-provider'
import { launchRun, carryOnRun } from './launch-run'
import { QueueHoursKeeper } from './queue-hours-keeper'
import { QueueNaming } from './queue-naming'
import { shortId, placeItem, placePlaceholder } from './queue-placing'
import { queueWorktree } from './queue-worktree'
import type { RunDesk } from './run-desk'
import type { QueueBook } from './queues/queue-book'
import * as folder from './queues/queue-folder'
import { setHours, forgetNapRun } from './queues/queue-nap'
import * as rules from './queues/queue-rules'

export type RunnerHost = {
  book: QueueBook
  desk: (projectPath: string) => RunDesk
  provider: (id: ProviderId) => ScenarioProvider | null
  /** Провайдер служебной работы (Settings → AI): им называются очереди. */
  service?: (() => ProviderId) | undefined
  worktreesRoot: string
  onQueues: () => void
  notify: (title: string, body: string) => void
  /** IDE закрывается: новых прогонов не поднимать. */
  isClosing: () => boolean
  /** Очереди, чей worktree сейчас удаляется (git на это тратит минуты). */
  removing: Set<string>
}

/**
 * Папка, где работает очередь: проект или папка проекта в её worktree; null - worktree удалён
 * или его папки больше нет на диске (стёрли руками) - CLI в ней упал бы с «claude ENOENT».
 */
const workdirOf = (queue: ScenarioQueue): string | null => {
  if (queue.workdir.kind === 'project') return queue.projectPath
  if (queue.workdir.removed || !existsSync(queue.workdir.projectDir)) return null

  return queue.workdir.projectDir
}

/** Что сказать человеку, когда очередь встала сама. */
const HOLD_WORDS: Record<string, string> = {
  stopAfter: 'stopped after %s, as you asked',
  failed: '%s did not finish. Nothing after it starts until you continue it or mark it done.',
  refused: '%s would not start. It is still first in line.',
}

/**
 * Исполнитель очередей: ставит сценарии, поднимает следующий, когда очередь свободна и папка
 * проекта её, решает, что делать по концу прогона, и исполняет правки человека. Сами решения -
 * чистые правила (`queues/queue-rules.ts`, папка - `queues/queue-folder.ts`), здесь - только их
 * исполнение: процессы, диск, git, уведомления.
 */
export class QueueRunner {
  /** Очереди, которые сейчас делают шаг: второй шаг той же очереди подождёт первого. */
  private readonly stepping = new Map<string, Promise<void>>()
  /** Идущие постановки: создание worktree длится минутами, выход из IDE их дожидается. */
  private readonly starting = new Set<Promise<unknown>>()
  private readonly naming: QueueNaming
  private readonly hours: QueueHoursKeeper

  constructor(private readonly host: RunnerHost) {
    this.naming = new QueueNaming(host)
    this.hours = new QueueHoursKeeper({
      ...host,
      carryOn: (runId) => this.carryOn(runId),
      step: (queueId) => this.step(queueId),
    })
  }

  /** Поставить сценарий: в новую очередь (с worktree или без) или в существующую. */
  start(request: ScenarioStartRequest, from = ''): Promise<ScenarioStartOutcome> {
    return this.track(this.startNow(() => placeItem(this.host, request), from))
  }

  /**
   * Поставить пометку - карточку без сценария на её месте в отправке колонки (ADR 0101).
   * Очередь пройдёт мимо неё, когда дойдёт.
   */
  startPlaceholder(request: QueuePlaceholderRequest): Promise<ScenarioStartOutcome> {
    return this.track(this.startNow(() => placePlaceholder(this.host, request), ''))
  }

  private track(work: Promise<ScenarioStartOutcome>): Promise<ScenarioStartOutcome> {
    this.starting.add(work)
    void work.finally(() => this.starting.delete(work))

    return work
  }

  private async startNow(
    place: () => ReturnType<typeof placeItem>,
    from: string,
  ): Promise<ScenarioStartOutcome> {
    if (this.host.isClosing()) return { ok: false, code: 'runBusy' }

    const placed = await place()
    if ('code' in placed) return { ok: false, ...placed }

    this.host.onQueues()
    void this.name(placed.queueId)
    await this.step(placed.queueId, from)

    return { ok: true, queueId: placed.queueId, itemId: placed.itemId }
  }

  /** Свободна ли папка проекта: никто её не держит и не ждёт - новая очередь без worktree начнёт сразу. */
  folderFree(projectPath: string): boolean {
    return folder.isFolderFree(this.host.book.all(), projectPath, Date.now())
  }

  /** Почему элемент не стартовал; null - стартовал или ещё ждёт своей очереди. */
  refusalOf(queueId: string, itemId: string): ScenarioCode | null {
    return this.host.book.get(queueId)?.items.find((item) => item.id === itemId)?.refusal ?? null
  }

  /** Сделать шаг очереди: поднять следующий, если она свободна. */
  step(queueId: string, from = ''): Promise<void> {
    const before = this.stepping.get(queueId) ?? Promise.resolve()
    const next = before
      .then(() => this.stepNow(queueId, from))
      .catch((error: unknown) => {
        console.warn('[scenarios] очередь споткнулась:', error)
      })

    this.stepping.set(queueId, next)
    void next.finally(() => {
      if (this.stepping.get(queueId) === next) this.stepping.delete(queueId)
    })

    return next
  }

  /**
   * Ждущий элемент берёт новый текст своей карточки трекера (ADR 0215). Встаёт за шагом очереди:
   * шаг мог уже запускать этот элемент с прежним текстом, и правка тогда достанется начатому
   * элементу, который её не возьмёт. false - элемент не ждёт или текст тот же.
   */
  async retext(queueId: string, itemId: string, text: QueueItemText): Promise<boolean> {
    await this.stepping.get(queueId)

    const queue = this.host.book.get(queueId)
    const changed = queue ? rules.retextItem(queue, itemId, text) : null

    if (!changed) return false

    this.host.book.put(changed)
    this.host.onQueues()

    return true
  }

  /** Выход из IDE ждёт шагов, которые уже начались: они могли быть посреди запуска. */
  async settle(): Promise<void> {
    this.hours.stop()
    await Promise.all([...this.starting, ...this.stepping.values()])
  }

  /** Человек сам поставил или снял паузу прогона: рабочие часы очереди его больше не будят. */
  touched(runId: string): void {
    this.hours.touched(runId)
  }

  /** Прогон кончился: элемент получает исход, очередь решает, встать ей или идти дальше. */
  async finished(run: ScenarioRun): Promise<void> {
    const found = this.host.book.byRun(run.id)

    if (!found) return

    const outcome: rules.ItemOutcome =
      run.state === 'done' || run.state === 'failed' ? run.state : 'stopped'
    // Шёл - значит держал папку: следующий элемент этой же очереди возьмёт её первым.
    const holding = folder.takeTurn(found.queue, this.host.book.all(), Date.now())
    // Кончился - будить нечего: проснувшись, очередь возьмёт следующий, а не этот.
    const settled = forgetNapRun(
      rules.settleItem(holding, found.itemId, outcome, Date.now()),
      run.id,
    )

    this.host.book.put(settled)
    this.host.onQueues()
    this.sayHold(found.queue, settled)
    await this.step(settled.id)
    this.passFolder(settled)
  }

  /** Правка очереди руками. */
  async act(queueId: string, action: QueueAction): Promise<ScenarioCode | null> {
    const queue = this.host.book.get(queueId)

    if (!queue) return 'queueGone'

    // Resume над недоделанным - продолжить его прогон с карточки, где он встал: мимо него очередь
    // не идёт (ADR 0082).
    const stuck = action.kind === 'resume' ? rules.resumeTarget(queue) : null

    if (stuck) return stuck.runId ? this.carryOn(stuck.runId) : 'runGone'

    const changed = this.applied(queue, action)

    if (!changed) return action.kind === 'close' ? 'queueBusy' : null

    this.host.book.put(changed)
    this.host.onQueues()

    if (action.kind === 'close') {
      this.passFolder(changed)
      await queueWorktree.dropIfEmpty(changed, this.host)

      return null
    }

    // Человек стёр имя - имя снова за ИИ.
    if (action.kind === 'rename' && changed.nameSource === 'fallback') void this.name(queueId)
    // Правка могла снять остановку (убран отказавший элемент, помечен выполненным) или поменять
    // часы (уснуть, проснуться) - шаг сразу, а не по таймеру.
    await this.step(queueId)
    // Правка могла и отпустить папку (помечен выполненным, убраны ждущие) или увести очередь из
    // ожидания - следующая в ожидании не ждёт удара часов.
    this.passFolder(changed)

    return null
  }

  /**
   * Закрыть открытые очереди, в которых две недели ничего не происходит (rules.isIdleTooLong), -
   * тем же путём, что кнопка Close: пустой worktree уходит вместе с ней. Очередь посреди шага не
   * трогается: шаг мог как раз поднимать её сценарий. Очередь в ожидании папки проекта тоже: она
   * не брошена, а ждёт держателя (ADR 0128), а давно стоящий держатель закроется сам и её пустит.
   */
  async closeIdle(now = Date.now()): Promise<void> {
    for (const queue of this.host.book.all()) {
      const isIdle = rules.isIdleTooLong(queue, now) && !folder.inLine(queue, now)

      if (isIdle && !this.stepping.has(queue.id)) {
        await this.act(queue.id, { kind: 'close' })
      }
    }
  }

  /** Удар часов сервиса: закрыть давно стоящие очереди, остальным - шаг (страховка таймеров). */
  async beat(): Promise<void> {
    await this.closeIdle()

    for (const queue of this.host.book.all()) await this.step(queue.id)
  }

  /** Подхватить остановленный прогон элемента: только последний прошедший, пока за ним пусто. */
  async carryOn(runId: string): Promise<ScenarioCode | null> {
    const found = this.host.book.byRun(runId)

    if (!found) return 'runGone'

    const reopened = rules.reopenItem(found.queue, found.itemId)

    if (!reopened) return 'runNotResumable'
    // Worktree очереди удалён или удаляется - прогону негде продолжаться.
    if (!workdirOf(found.queue) || this.host.removing.has(found.queue.id)) return 'worktreeFailed'

    const item = reopened.items.find((one) => one.id === found.itemId)
    const provider = item && this.host.provider(item.provider)

    if (!provider) return 'providerMissing'

    const refusal = await carryOnRun(this.host.desk(found.queue.projectPath), provider, runId)

    if (refusal) return refusal

    // Пока прогон поднимался, очередь могли поправить (убрать ждущие, добавить): элемент
    // помечается идущим в свежей очереди, а не в снимке до ожидания. Закрыли за это время - её
    // не открывать: прогон доиграет, и его исход ляжет на элемент.
    const fresh = rules.reopenItem(this.host.book.get(found.queue.id) ?? reopened, found.itemId)

    if (fresh) this.host.book.put(fresh)

    this.host.onQueues()

    return null
  }

  /** Имя от ИИ - см. QueueNaming: принимается ответ только на свежий вопрос. */
  name(queueId: string): Promise<void> {
    return this.naming.name(queueId)
  }

  /**
   * Шаг и папка проекта: очередь, которая держала папку (или взяла её в этом шаге) и отпустила -
   * сделала своё, встала, уснула, не стартовала, - отдаёт её следующей в ожидании сразу.
   */
  private async stepNow(queueId: string, from: string): Promise<void> {
    const before = this.host.book.get(queueId)

    if (!before || this.host.isClosing()) return

    const held = folder.holdsFolder(before, Date.now())
    const took = await this.advance(queueId, from)
    const after = this.host.book.get(queueId)

    if ((held || took) && !(after && folder.holdsFolder(after, Date.now()))) this.passFolder(before)
  }

  /** Сам шаг; true - очередь взяла папку проекта в этом шаге. */
  private async advance(queueId: string, from: string): Promise<boolean> {
    // Сначала часы: вне окна идущий встаёт на паузу, в начале окна - снимается с неё.
    await this.hours.keep(queueId)

    const found = this.host.book.get(queueId)

    if (!found) return false

    const now = Date.now()
    // Следующий ждёт успеха, а перед ним неуспех - очередь встаёт и говорит почему.
    const held = rules.holdBeforeFailure(found, now)
    // Папка проекта: держит, встаёт в ожидание, получает свою очередь или отпускает.
    const queue = folder.takeTurn(held, this.host.book.all(), now)

    if (queue !== found) {
      // Только место у папки - не дело очереди: оно не держит открытой ту, где ничего не идёт.
      this.host.book.put(queue, { quiet: held === found })
      this.host.onQueues()
    }

    if (held !== found) {
      this.sayHold(found, held)

      return false
    }

    const took = queue.turn?.kind === 'holding' && found.turn?.kind !== 'holding'

    // Папку держит другая очередь - ждать своей очереди: её позовут, когда папка освободится.
    if (!folder.hasTurn(queue)) return false

    // Дошла до пометок (карточек без сценария) - проходит мимо них к сценарию за ними; ничего
    // за ними нет - папка ей больше не нужна.
    const passed = folder.takeTurn(rules.passPlaceholders(queue, now), this.host.book.all(), now)

    if (passed !== queue) {
      this.host.book.put(passed)
      this.host.onQueues()
    }

    const item = rules.nextToStart(passed, Date.now())

    // Worktree удаляется прямо сейчас - в его папке ничего не начинать.
    if (!item || this.host.removing.has(queueId)) return took

    const provider = this.host.provider(item.provider)
    const runId = shortId()
    const cwd = workdirOf(passed)
    const launched = !cwd
      ? { code: 'worktreeFailed' as const }
      : provider
        ? await launchRun(this.host.desk(passed.projectPath), provider, {
            id: item.scenarioId,
            scope: item.scope,
            inputs: item.inputs,
            from,
            runId,
            cwd,
            queueId,
            itemId: item.id,
          })
        : { code: 'providerMissing' as const }
    const latest = this.host.book.get(queueId) ?? passed
    // Не стартовал - очередь встала и папку отпускает: продолженная потом Resume, она встанет в
    // ожидание, а не пройдёт мимо тех, кто ждал.
    const next =
      'code' in launched
        ? folder.takeTurn(
            rules.markRefused(latest, item.id, launched.code, Date.now()),
            this.host.book.all(),
            Date.now(),
          )
        : rules.markStarted(latest, item.id, runId)

    this.host.book.put(next)
    this.host.onQueues()

    if ('code' in launched) this.sayHold(latest, next)

    return took
  }

  /**
   * Папка проекта, возможно, освободилась - шаг каждой очереди в ожидании, по порядку: начнёт
   * первая, остальные останутся ждать. Папку ещё кто-то держит - звать некого: ждущих позовут,
   * когда отпустит и он.
   */
  private passFolder(queue: ScenarioQueue): void {
    if (queue.workdir.kind !== 'project') return

    const all = this.host.book.all()
    const now = Date.now()
    const isHeld = all.some(
      (one) => one.projectPath === queue.projectPath && folder.holdsFolder(one, now),
    )

    if (isHeld) return

    for (const waiting of folder.folderLine(all, queue.projectPath, now)) void this.step(waiting.id)
  }

  private applied(queue: ScenarioQueue, action: QueueAction): ScenarioQueue | null {
    switch (action.kind) {
      case 'remove':
        return rules.removeItem(queue, action.itemId)
      case 'move':
        return rules.moveItem(queue, action.itemId, action.by)
      case 'stopAfter':
        return rules.setStopAfter(queue, action.itemId)
      case 'resume':
        return rules.resumeQueue(queue)
      case 'markDone':
        return rules.markDoneByHand(queue, action.itemId, Date.now())
      case 'rename':
        return rules.renameQueue(queue, action.name, 'user')
      case 'clear':
        return rules.clearWaiting(queue)
      case 'hours':
        return setHours(queue, action.hours)
      case 'alongside':
        return folder.runAlongside(queue, Date.now())
      case 'close':
        return rules.closeQueue(queue, Date.now())
    }
  }

  /** Очередь только что встала сама - сказать почему уведомлением ОС. */
  private sayHold(before: ScenarioQueue, after: ScenarioQueue) {
    const hold = after.hold

    if (!hold || before.hold === hold) return

    const item = after.items.find((one) => one.id === hold.itemId)
    const words = HOLD_WORDS[hold.reason]

    if (item && words) this.host.notify(after.name, words.replace('%s', item.scenarioName))
  }
}
