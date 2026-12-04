import type { CliTask, ClosedReason, ToolFeedItem, CliTaskOutcome } from '@shared/conversation-feed'

import type { CliMessage } from '../cli/cli-messages'
import { recordField, stringField } from '../cli/cli-messages'
import type { FeedStore } from '../../agents/feed/feed-store'
import { AgentLines } from './agent-lines'
import {
  AGENT_CALLS,
  NOTIFIED_TASK,
  NOTIFIED_RESULT,
  NOTIFIED_STATUS,
  LAUNCHED_TASK_ID,
  NOTIFIED_SUMMARY,
  SHELL_TASK_TYPES,
  BACKGROUND_LAUNCH,
  NOTIFIED_TOOL_USE,
  NOTIFICATION_BLOCK,
} from './agent-tasks.constants'
import type { ShellKind } from './cli-task'
import {
  tagOf,
  textOf,
  newTask,
  withStep,
  outcomeOf,
  shellName,
  kindOfCall,
  isShellTask,
  shellKindOf,
  isBackgroundCommand,
} from './cli-task'
import { claudeToolAction } from './tool-action'
import { fleetOf } from './workflow-fleet'

/** Фоновая задача, погибшая с процессом: лента скажет о ней отметкой своего вида. */
export type LostTask = { kind: ShellKind; name: string }

/**
 * Задачи CLI (события task_*): субагенты, флоты workflow, фоновые команды и наблюдатели
 * Monitor (агент кончил ход и ждёт их событий - работа идёт, хоть хода и нет). Такая задача
 * приходит двумя путями (вызов в ответе модели и системные события), переживает ход,
 * который её поднял, и находится по двум именам (tool_use_id и task_id). Агента,
 * поднятого скиллом, вызова Task в потоке нет вовсе - для него заводится свой вызов.
 * Агент, которого модель продолжила сообщением (SendMessage), приходит новым task_started
 * с прежним task_id - и снова идёт в своей карточке (запись - `__fixtures__/agent-resume.ndjson`).
 * Всё узнанное ложится в поле task вызова; учёт фонового - здесь.
 */
export class AgentTasks {
  /** task_id CLI → id вызова в ленте. */
  private readonly cards = new Map<string, string>()
  /** Агенты и флоты в фоне: ход их не ждёт, конец придёт уведомлением. */
  private readonly background = new Set<string>()
  /** Идущие фоновые команды и наблюдатели: task_id → id вызова Bash или Monitor. */
  private readonly commands = new Map<string, string>()
  /** Строки продолженных агентов, которые встали своей карточкой. */
  private readonly lines: AgentLines

  constructor(private readonly store: FeedStore) {
    this.lines = new AgentLines(store)
  }

  /**
   * Идут фоновые агенты, флоты, агенты скилла. Команды и наблюдатели - отдельно (hasCommands):
   * их держит процесс CLI, а не агент, и у них свой чип над лентой.
   */
  get hasWork(): boolean {
    return [...this.background].some((id) => this.tool(id)?.status === 'running')
  }

  /** Идут фоновые команды или наблюдатели: они живут в процессе CLI и умрут вместе с ним. */
  get hasCommands(): boolean {
    return this.commands.size > 0
  }

  /** Конец хода этот вызов не закрывает: он в фоне и отчитается уведомлением. */
  isBackground(id: string): boolean {
    return this.background.has(id)
  }

  /** Продолженные агенты, чьи строки ждут связки с карточкой: их первый запуск знает диск. */
  takeUnlinked(): string[] {
    return this.lines.takeWaiting()
  }

  /** Первый запуск агента назван: его строки - в карточку, и пришедшие, и будущие. */
  linkLaunch(taskId: string, launchId: string): void {
    const card = this.agentCardOf(taskId)

    if (card) this.lines.link(launchId, card.id)
  }

  /** Строка CLI с родителем, каким его знает лента (`AgentLines`). */
  relink(message: CliMessage): CliMessage {
    return this.lines.relink(message)
  }

  /** Строка task_* CLI. true - строка разобрана здесь, сборщику дальше её не нести. */
  applySystem(message: CliMessage, at: number): boolean {
    const subtype = message.subtype ?? ''

    if (!subtype.startsWith('task_')) return false

    const taskId = stringField(message, 'task_id')

    if (subtype === 'task_started') this.started(message, taskId, at)
    else if (subtype === 'task_progress') this.progress(message, taskId)
    else if (subtype === 'task_notification') this.notified(message, taskId, at)

    return true
  }

  /**
   * Результат вызова. true - это подтверждение запуска в фон («Async agent launched»,
   * «Workflow launched in background»), а не отчёт: вызов остаётся идущим.
   */
  onToolResult(call: ToolFeedItem, text: string): boolean {
    if (!AGENT_CALLS.has(call.name) || !BACKGROUND_LAUNCH.test(text)) return false

    const launched = LAUNCHED_TASK_ID.exec(text)?.[1] ?? ''
    const task = call.task ?? newTask(launched, kindOfCall(call.name), true, call.startedAt)
    const taskId = task.taskId || launched

    this.background.add(call.id)
    if (taskId) this.cards.set(taskId, call.id)
    this.setTask(call, { ...task, taskId, background: true })

    return true
  }

  /**
   * Процесс ушёл (умер или заменён нарочно): фоновые агенты закрыты с причиной, фоновые
   * команды и наблюдатели остановлены - они дети процесса CLI, и IDE гасит его вместе со всей
   * группой (CLI и сам добивает их на выходе: в уведомлении - killed). Возвращает оборванные:
   * лента скажет о каждой, иначе их чип пропал бы молча, а агент ждал бы отчёта или события.
   */
  release(reason: ClosedReason, at: number): LostTask[] {
    const lost: LostTask[] = []

    for (const id of this.background) {
      const call = this.tool(id)

      if (call?.status !== 'running') continue

      this.store.put({
        ...call,
        status: 'interrupted',
        closedReason: reason,
        endedAt: at,
        ...(call.task ? { task: { ...call.task, endedAt: at } } : {}),
      })
    }

    for (const id of this.commands.values()) {
      const call = this.tool(id)

      if (!call?.task) continue

      this.setTask(call, { ...call.task, outcome: 'stopped', endedAt: at })
      lost.push({
        kind: call.task.kind === 'monitor' ? 'monitor' : 'command',
        name: shellName(call),
      })
    }

    this.forget()

    return lost
  }

  /** Забыть учёт, не трогая ленту: транскрипт прочитан, страница истории собрана. */
  forget(): void {
    this.cards.clear()
    this.background.clear()
    this.commands.clear()
    this.lines.forget()
  }

  /** Лента обрезана (откат, /clear): учёт отрезанных вызовов уходит с ними. */
  prune(): void {
    for (const [taskId, id] of this.cards) if (!this.tool(id)) this.cards.delete(taskId)
    for (const id of this.background) if (!this.tool(id)) this.background.delete(id)
    for (const [taskId, id] of this.commands) if (!this.tool(id)) this.commands.delete(taskId)
    this.lines.prune()
  }

  /**
   * Строка транскрипта о фоновой задаче, только для replay: живьём конец приходит своим
   * событием, и итог лёг бы в карточку дважды. Уведомление CLI пишет агенту от имени человека,
   * отчёт агента в нём - <result>. В режиме Auto отчёт приходит раньше служебной строкой
   * (SubagentHandback, `origin.handback`), а уведомление вместо него отсылает к ней.
   */
  applyReplayed(message: CliMessage, at: number): void {
    const origin = recordField(message, 'origin')

    if (origin['handback'] === true) {
      const card = this.agentCardOf(stringField(origin, 'senderTaskId'))

      if (card) this.report(card, stringField(origin, 'handbackReportText'), at)

      return
    }

    for (const block of textOf(recordField(message, 'message')['content']).match(
      NOTIFICATION_BLOCK,
    ) ?? []) {
      const call = this.tool(tagOf(NOTIFIED_TOOL_USE, block))

      if (!call) continue

      const outcome = outcomeOf(tagOf(NOTIFIED_STATUS, block))
      const summary = tagOf(NOTIFIED_SUMMARY, block)

      if (AGENT_CALLS.has(call.name)) {
        this.finish(call, outcome, tagOf(NOTIFIED_RESULT, block) || summary, at)
      } else if (isBackgroundCommand(call)) {
        const task = call.task ?? newTask(tagOf(NOTIFIED_TASK, block), 'command', true, 0)

        this.setTask(call, { ...task, outcome, summary, endedAt: at })
      }
    }
  }

  private started(message: CliMessage, taskId: string, at: number) {
    if (!taskId) return

    const toolUseId = stringField(message, 'tool_use_id')
    const call = this.tool(toolUseId)
    const taskType = stringField(message, 'task_type')

    if (SHELL_TASK_TYPES.has(taskType)) {
      const kind = call ? shellKindOf(call) : null

      if (!call || !kind) return

      this.commands.set(taskId, call.id)

      return this.setTask(call, newTask(taskId, kind, true, at))
    }

    if (call && AGENT_CALLS.has(call.name)) {
      const task =
        call.task ?? newTask(taskId, kindOfCall(call.name), this.isBackground(call.id), at)

      this.cards.set(taskId, call.id)

      return this.setTask(call, { ...task, taskId, startedAt: at })
    }

    // Агента продолжили сообщением (SendMessage): task_id прежний, а tool_use_id - вызова
    // SendMessage. Это тот же агент: оживает его карточка, а не встаёт новая или ничего.
    const known = this.agentCardOf(taskId)

    if (known) return this.resume(known, message, taskId, at)

    const id = toolUseId && !this.store.get(toolUseId) ? toolUseId : taskId

    this.startOwnCall(message, taskId, id, at)

    // Карточка под task_id: tool_use_id события - чужой вызов (SendMessage), прежней карточки в
    // ленте нет. Строки агента придут под id его первого запуска - их надо связать с этой.
    if (id === taskId) this.lines.wait(taskId)
  }

  /**
   * Агент, поднятый скиллом (/code-review): вызова Task в потоке нет, есть только
   * событие запуска. Его вызов заводится здесь под tool_use_id события - строки самого
   * агента придут с ним же в parent_tool_use_id и встанут внутрь карточки.
   */
  private startOwnCall(message: CliMessage, taskId: string, id: string, at: number) {
    this.cards.set(taskId, id)

    if (this.store.get(id)) return

    const workflow = stringField(message, 'task_type') === 'local_workflow'
    const description = stringField(message, 'description')
    const subagentType = stringField(message, 'subagent_type')

    const name = workflow ? 'Workflow' : 'Agent'
    const input = {
      ...(description ? { description } : {}),
      ...(subagentType ? { subagent_type: subagentType } : {}),
    }

    this.background.add(id)
    this.store.put({
      kind: 'tool',
      id,
      parentToolUseId: stringField(message, 'parent_tool_use_id') || null,
      name,
      input,
      action: claudeToolAction(name, input),
      status: 'running',
      result: null,
      startedAt: at,
      endedAt: 0,
      closedReason: null,
      task: {
        ...newTask(taskId, workflow ? 'workflow' : 'agent', true, at),
        activity: description,
      },
    })
  }

  /**
   * Агент снова в работе по сообщению модели - после своего отчёта, обрыва процесса или из
   * ленты транскрипта: карточка снова идёт с нового запуска и держит работу разговора, конец
   * придёт уведомлением. Строки агента CLI и дальше пишет с tool_use_id первого запуска, так
   * что журнал продолжается в той же карточке. Прежний отчёт виден, пока не придёт новый.
   */
  private resume(card: ToolFeedItem, message: CliMessage, taskId: string, at: number) {
    const task = card.task ?? newTask(taskId, 'agent', true, at)
    const activity = stringField(message, 'description') || task.activity

    // Карточка, вставшая под task_id, после перезапуска процесса забыла связку строк.
    if (card.id === taskId) this.lines.wait(taskId)
    this.cards.set(taskId, card.id)
    this.background.add(card.id)
    this.store.put({
      ...card,
      status: 'running',
      startedAt: at,
      endedAt: 0,
      closedReason: null,
      task: {
        ...task,
        taskId,
        background: true,
        startedAt: at,
        endedAt: 0,
        outcome: null,
        activity,
      },
    })
  }

  private progress(message: CliMessage, taskId: string) {
    const call = this.cardOf(taskId, message)
    const task = call?.task

    if (!call || !task || isShellTask(task)) return

    const activity = stringField(message, 'description') || task.activity
    const fleet = fleetOf(message['workflow_progress'])

    if (fleet) return this.setTask(call, { ...task, kind: 'workflow', fleet, activity })

    // У workflow last_tool_name - метка последнего шевельнувшегося агента флота: флот из
    // девяти писал бы девять одинаковых строк и ни слова про девять. Решает задача, а не
    // событие: между отчётами CLI шлёт голые события с одной этой меткой.
    if (task.kind === 'workflow') return this.setTask(call, { ...task, activity })

    const step = stringField(message, 'last_tool_name')
    // Инструмент без своего описания CLI подписывает описанием агента - словами шага это не считается.
    const said = stringField(message, 'description')
    const own = said === stringField(call.input, 'description') ? '' : said

    this.setTask(call, {
      ...task,
      activity,
      ...(step
        ? withStep(task, { kind: claudeToolAction(step, {}).kind, tool: step, activity: own })
        : {}),
    })
  }

  private notified(message: CliMessage, taskId: string, at: number) {
    const outcome = outcomeOf(stringField(message, 'status'))
    // В режиме Auto отчёт пришёл сообщением (SubagentHandback), summary лишь отсылает к нему, а
    // сам отчёт уведомление несёт отдельно (2.1.331, `__fixtures__/agent-handback.ndjson`).
    const handback = stringField(recordField(message, 'handback_report'), 'text')
    const summary = handback || stringField(message, 'summary')
    const commandId = this.commands.get(taskId)
    const call = commandId ? this.tool(commandId) : this.cardOf(taskId, message)

    if (commandId) this.commands.delete(taskId)
    if (!call) return

    if (isShellTask(call.task) || isBackgroundCommand(call)) {
      const task = call.task ?? newTask(taskId, 'command', true, 0)

      return this.setTask(call, { ...task, outcome, summary, endedAt: at })
    }

    if (AGENT_CALLS.has(call.name)) this.finish(call, outcome, summary, at)
  }

  /**
   * Отчёт агента сообщением из транскрипта (режим Auto): итог карточки, идущая закрывается. Он
   * важнее и итога закрытой: продолженный агент отчитывается каждым запуском, видно последний.
   */
  private report(card: ToolFeedItem, text: string, at: number) {
    if (!text) return

    this.finish(card, 'completed', text, at)

    const closed = this.tool(card.id)

    if (closed) this.store.put({ ...closed, result: { text, isError: false, truncated: false } })
  }

  /** Конец агента по уведомлению. Идущий вызов закрывается им; закрытый результатом - только итог задачи. */
  private finish(call: ToolFeedItem, outcome: CliTaskOutcome, summary: string, at: number) {
    const task = call.task ?? newTask('', kindOfCall(call.name), false, call.startedAt)
    const closing = call.status === 'running'
    const status = outcome === 'failed' ? 'error' : outcome === 'stopped' ? 'interrupted' : 'done'

    this.background.delete(call.id)
    this.store.put({
      ...call,
      ...(closing && {
        status,
        result: summary
          ? { text: summary, isError: outcome === 'failed', truncated: false }
          : call.result,
        endedAt: at,
        closedReason: outcome === 'stopped' ? ('stopped' as const) : null,
      }),
      task: { ...task, outcome, summary, endedAt: at },
    })
  }

  /** Вызов задачи: по task_id, по tool_use_id события, по самому task_id как id вызова. */
  private cardOf(taskId: string, message: CliMessage): ToolFeedItem | undefined {
    return (
      this.tool(this.cards.get(taskId) ?? '') ??
      this.tool(stringField(message, 'tool_use_id')) ??
      this.tool(taskId)
    )
  }

  /**
   * Карточка агента по task_id: из учёта, а когда учёт забыт (перезапуск процесса, лента из
   * транскрипта) - по задаче в самой ленте: её имя карточка хранит.
   */
  private agentCardOf(taskId: string): ToolFeedItem | undefined {
    return (
      this.tool(this.cards.get(taskId) ?? '') ??
      this.store.items.findLast(
        (item): item is ToolFeedItem =>
          item.kind === 'tool' && AGENT_CALLS.has(item.name) && item.task?.taskId === taskId,
      )
    )
  }

  private tool(id: string): ToolFeedItem | undefined {
    const item = id ? this.store.get(id) : undefined

    return item?.kind === 'tool' ? item : undefined
  }

  private setTask(call: ToolFeedItem, task: CliTask) {
    this.store.put({ ...call, task })
  }
}
