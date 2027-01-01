import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ClaudeService } from '../claude-service'
import type { CliProcess } from '../cli/cli-process'
import { AccountMoves } from '../panel/account-moves'
import { CarryOnDesk } from '../panel/carry-on-desk'
import { PanelDesk } from '../panel/panel-desk'
import { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { IDLE_SLEEP_MS } from '../../agents/conversation/conversation.constants'
import { freshConversation } from '../../agents/panel/panel-state'
import { ORDINARY_HARNESS } from '../../project-harness/__fixtures__/ordinary'
import type { ClaudeHost } from './claude-conversation'
import { claudeOf } from './claude-conversation'
import { claudeDriver } from './claude-driver'
import { ClaudeSession } from './claude-session'
import {
  REWOUND_DENY,
  COMMAND_RESULT_GRACE_MS,
  BACKGROUND_WAKE_GRACE_MS,
} from './conversation.constants'
import { PLAN_ANSWERED_IN_CHAT } from './pending-requests'
import { rewind } from './rewind'
import { openClaudeSession } from './spawn'

vi.mock('./spawn', () => ({ openClaudeSession: vi.fn() }))

type Block = { type: string; text?: string }
type Written = { type: string; uuid?: string; message?: { content: Block[] } }

/** Процесс CLI без процесса: запоминает, что ему написали, гасится по команде теста. */
const fakeProcess = () => {
  const state = { alive: true, stopping: false }
  const fake = {
    texts: [] as string[],
    uuids: [] as string[],
    imageCounts: [] as number[],
    answers: [] as unknown[],
    /** Ответы на управляющие запросы по subtype; нет - пустой ответ. */
    replies: {} as Record<string, unknown>,
    write: vi.fn((message: Written) => {
      if (message.type !== 'user') return

      const content = message.message?.content ?? []

      fake.texts.push(content.find((block) => block.type === 'text')?.text ?? '')
      fake.imageCounts.push(content.filter((block) => block.type === 'image').length)
      fake.uuids.push(message.uuid ?? '')
    }),
    respond: vi.fn((_id: string, answer: unknown) => fake.answers.push(answer)),
    control: vi.fn((request: { subtype: string }) =>
      Promise.resolve(fake.replies[request.subtype] ?? {}),
    ),
    stop: vi.fn(() => {
      state.alive = false

      return Promise.resolve()
    }),
    kill: vi.fn(() => {
      state.stopping = true
    }),
    get isAlive() {
      return state.alive && !state.stopping
    },
    get isStopping() {
      return state.stopping && state.alive
    },
  }

  return fake
}

type FakeProcess = ReturnType<typeof fakeProcess>

/**
 * installed - стоит ли CLI: без него разговор не начинается (причина cli-not-found). chosen - окно
 * контекста из Settings, тест меняет его на ходу.
 */
const makeRuntime = (
  installed: { value: boolean },
  chosen: { window: number | null } = { window: null },
) => {
  const host: ClaudeHost = {
    harness: ORDINARY_HARNESS,
    prepareHarness: ({ fork }) =>
      Promise.resolve({
        args: [],
        env: {},
        fork: fork ?? null,
        isIsolated: false,
        exited: () => undefined,
      }),
    driver: claudeDriver(() => host),
    cli: () =>
      Promise.resolve(
        installed.value
          ? {
              binary: 'claude',
              env: {},
              features: {
                manualMode: true,
                allowSkipPermissions: true,
                safeMode: true,
                autoCompactWindow: true,
              },
            }
          : null,
      ),
    onChange: () => undefined,
    onFeedPatch: () => undefined,
    onCommands: () => undefined,
    onModels: () => undefined,
    knownCommands: () => [],
    thumbnail: () => '',
    accountId: () => '',
    onUsageHint: () => undefined,
    onCall: () => undefined,
    mcpConfig: () => Promise.resolve(null),
    remote: () => null,
    contextWindow: () => chosen.window,
  }
  const runtime = new ConversationRuntime(
    freshConversation({
      id: 'c1',
      projectPath: '/p',
      sessionId: 's1',
      title: '',
      model: null,
      effort: null,
      permissionMode: 'default',
      queue: [],
      fork: null,
      updatedAt: 0,
    }),
    host,
  )

  // Транскрипта нет: лента не читает диск и не спрашивает login shell.
  vi.spyOn(runtime.feed, 'ensureLoaded').mockResolvedValue()

  return runtime
}

/** Сессии над поддельными процессами: поток и выход идут через ту, что владеет процессом. */
const sessions = new Map<FakeProcess, ClaudeSession>()

/** Сессия поддельного процесса - как её поднял бы драйвер. */
const sessionOf = (fake: FakeProcess): ClaudeSession => {
  const session = sessions.get(fake)

  if (!session) throw new Error('Процесс не поднимался')

  return session
}

/** Следующий поднятый процесс - этот. */
const nextProcess = (fake: FakeProcess) =>
  vi.mocked(openClaudeSession).mockImplementationOnce((runtime) => {
    const session = new ClaudeSession(runtime, fake as unknown as CliProcess)

    sessions.set(fake, session)

    return Promise.resolve(session)
  })

const askPermission = (
  runtime: ConversationRuntime,
  fake: FakeProcess,
  id: string,
  tool: { name: string; input: Record<string, unknown> } = {
    name: 'Bash',
    input: { command: 'ls' },
  },
) =>
  sessionOf(fake).handleControlRequest({
    type: 'control_request',
    request_id: id,
    request: {
      subtype: 'can_use_tool',
      tool_use_id: `tool-${id}`,
      tool_name: tool.name,
      input: tool.input,
    },
  })

/** Строка потока CLI - как её получил бы разговор от живого процесса. */
const receive = (runtime: ConversationRuntime, fake: FakeProcess, message: object) =>
  sessionOf(fake).handleMessage(message as never)

/** Ход кончился: вкладка свободна, очередь и сон - как после итога (без самого итога в ленте). */
const finishTurn = (runtime: ConversationRuntime, isClean = true) => {
  runtime.abandonTurn()
  runtime.syncStatus()
  runtime.afterTurn(isClean)
}

/**
 * Настоящая запись CLI 2.1.293: /compact первым сообщением процесса, поднятого с --resume
 * (статус, init после сжатия, граница, итог без шагов и отметки команды). command - uuid
 * нашего сообщения, его CLI повторяет в отметках и итоге.
 */
const compactLines = (command: string): object[] =>
  readFileSync(join(import.meta.dirname, '__fixtures__/compact-fresh.ndjson'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line.replaceAll('{{command}}', command)) as object)

/** Настоящая запись CLI 2.1.293 из папки __fixtures__ (своей или ленты) - строками потока. */
const recorded = (path: string): Record<string, unknown>[] =>
  readFileSync(join(import.meta.dirname, path), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>)

/** Отметка CLI о команде. */
const lifecycle = (command: string, state: string) => ({
  type: 'command_lifecycle',
  command_uuid: command,
  state,
})

/** Сообщение без картинок. */
const msg = (text: string) => ({ text, images: [] })

/** Агент поднял фоновую команду (как CLI 2.1.293): вызов, task_started, «running in background». */
const startBackgroundCommand = (runtime: ConversationRuntime, fake: FakeProcess) => {
  const input = {
    command: 'pnpm check',
    description: 'Run final full project check',
    run_in_background: true,
  }

  receive(runtime, fake, {
    type: 'assistant',
    message: { id: 'm1', content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input }] },
  })
  receive(runtime, fake, {
    type: 'system',
    subtype: 'task_started',
    task_id: 'sh-1',
    tool_use_id: 'b1',
    task_type: 'local_bash',
    is_backgrounded: true,
  })
  receive(runtime, fake, {
    type: 'user',
    message: {
      content: [
        { type: 'tool_result', tool_use_id: 'b1', content: 'Command running in background' },
      ],
    },
  })
}

const queueTexts = (runtime: ConversationRuntime) => runtime.meta.queue.map((item) => item.text)

beforeEach(() => vi.mocked(openClaudeSession).mockReset())

afterEach(() => vi.useRealTimers())

describe('разговор, который не может начаться', () => {
  it('сообщения не пропадают: ждут в очереди по порядку, разговор не висит в работе', async () => {
    const runtime = makeRuntime({ value: false })

    await runtime.send(msg('first'))
    await runtime.send(msg('second'))

    expect(runtime.meta.error).toBe('cli-not-found')
    expect(runtime.meta.status).toBe('idle')
    expect(queueTexts(runtime)).toEqual(['first', 'second'])
  })

  it('снятая причина отправляет ждавшее; не вышло снова - сообщения не двоятся', async () => {
    const runtime = makeRuntime({ value: false })

    await runtime.send(msg('first'))
    await runtime.send(msg('second'))
    await runtime.resolveError('cli-not-found')

    expect(runtime.meta.error).toBe('cli-not-found')
    expect(queueTexts(runtime)).toEqual(['first', 'second'])
  })

  it('причину сняли в обход панели - ждавшее уходит первым, новое за ним, по разу', async () => {
    const installed = { value: false }
    const runtime = makeRuntime(installed)
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('A'))
    installed.value = true
    await runtime.send(msg('B'))

    expect(fake.texts).toEqual(['A'])
    expect(queueTexts(runtime)).toEqual(['B'])

    finishTurn(runtime)
    await vi.waitFor(() => expect(fake.texts).toEqual(['A', 'B']))
    expect(runtime.meta.queue).toEqual([])
  })

  it('чужая причина ничего не снимает', async () => {
    const runtime = makeRuntime({ value: false })

    await runtime.send(msg('hello'))
    await runtime.resolveError('project-missing')

    expect(runtime.meta.error).toBe('cli-not-found')
  })
})

describe('очередь и вопросы', () => {
  it('очередь не отвечает за человека на вопрос фонового субагента', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    askPermission(runtime, fake, 'r1')
    await runtime.enqueue(msg('later'))
    finishTurn(runtime)

    expect(fake.answers).toEqual([])
    expect(queueTexts(runtime)).toEqual(['later'])

    runtime.respond('r1', { kind: 'permission', decision: { behavior: 'allow' } })

    await vi.waitFor(() => expect(fake.texts).toEqual(['hello', 'later']))
    expect(fake.answers).toHaveLength(1)
  })

  it('CLI сам снял вопрос фонового субагента после хода - очередь уходит', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    askPermission(runtime, fake, 'r1')
    await runtime.enqueue(msg('later'))
    finishTurn(runtime)

    expect(queueTexts(runtime)).toEqual(['later'])

    sessionOf(fake).handleControlRequest({ type: 'control_cancel_request', request_id: 'r1' })

    await vi.waitFor(() => expect(fake.texts).toEqual(['hello', 'later']))
    expect(runtime.held).toEqual([])
    expect(fake.answers).toEqual([])
  })

  it('команда при висящем вопросе ждёт в очереди и не снимает вопрос', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    askPermission(runtime, fake, 'r1')
    await runtime.send(msg('/compact'))

    expect(fake.answers).toEqual([])
    expect(runtime.meta.pending).not.toBeNull()
    expect(queueTexts(runtime)).toEqual(['/compact'])
  })

  it('«отправить сейчас» для команды посреди хода останавливает ход, и команда уходит первой', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    await runtime.enqueue(msg('task'))
    await runtime.enqueue(msg('/compact'))

    const command = runtime.meta.queue.find((item) => item.text === '/compact')

    await runtime.sendQueued(command?.id ?? '')

    // Команда посреди хода пропала бы - она ждёт головой очереди конца остановленного хода.
    expect(queueTexts(runtime)).toEqual(['/compact', 'task'])
    expect(runtime.meta.stopRequestedAt).not.toBeNull()
    expect(fake.texts).toEqual(['hello'])

    receive(runtime, fake, { type: 'result', num_turns: 1, result: '', total_cost_usd: 0 })

    await vi.waitFor(() => expect(fake.texts).toEqual(['hello', '/compact']))
    expect(queueTexts(runtime)).toEqual(['task'])
    // Остановка ради команды - не «стоп» человека: остальная очередь не придержана.
    expect(runtime.meta.queueHold).toBeUndefined()
  })
})

describe('процесс', () => {
  it('сообщение после «погасить» ждёт конца старого процесса и уходит в новый', async () => {
    const runtime = makeRuntime({ value: true })
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))
    first.stop.mockImplementationOnce(() => {
      sessionOf(first).handleExit(null, '')

      return Promise.resolve()
    })
    runtime.forceStop()
    await runtime.send(msg('again'))

    expect(first.texts).toEqual(['hello'])
    expect(second.texts).toEqual(['again'])
  })

  it('очередь, которая ждёт человека после остановки, не мешает процессу уснуть', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    await runtime.enqueue(msg('later'))
    finishTurn(runtime, false)
    await vi.advanceTimersByTimeAsync(IDLE_SLEEP_MS + 1)

    expect(fake.stop).toHaveBeenCalled()
    expect(queueTexts(runtime)).toEqual(['later'])
  })

  it('процесс не засыпает посреди workflow: флот работает после конца хода', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('review'))
    receive(runtime, fake, {
      type: 'assistant',
      message: { id: 'm1', content: [{ type: 'tool_use', id: 'w1', name: 'Workflow', input: {} }] },
    })
    receive(runtime, fake, {
      type: 'system',
      subtype: 'task_started',
      task_id: 'wf-1',
      tool_use_id: 'w1',
      task_type: 'local_workflow',
    })
    receive(runtime, fake, {
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: 'w1', content: 'Workflow launched in background.' },
        ],
      },
    })
    finishTurn(runtime)
    await vi.advanceTimersByTimeAsync(IDLE_SLEEP_MS * 2)

    expect(fake.stop).not.toHaveBeenCalled()

    receive(runtime, fake, {
      type: 'system',
      subtype: 'task_notification',
      task_id: 'wf-1',
      status: 'completed',
    })
    await vi.advanceTimersByTimeAsync(IDLE_SLEEP_MS + 1)

    expect(fake.stop).toHaveBeenCalled()
  })
})

describe('откат', () => {
  it('висящий вопрос субагента получает отказ, а не ждёт вечно', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    finishTurn(runtime)
    askPermission(runtime, fake, 'r1')
    fake.replies['rewind_conversation'] = { rewound: true }

    const outcome = await rewind(runtime, fake.uuids[0] ?? '', 'conversation')

    expect(outcome).toMatchObject({ rewound: true })
    expect(fake.answers).toEqual([{ behavior: 'deny', message: REWOUND_DENY }])
    expect(runtime.meta.status).toBe('idle')
  })

  it('ход, который CLI начал сам после отката идущего хода, доходит до конца', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    fake.replies['rewind_conversation'] = { rewound: true }
    await rewind(runtime, fake.uuids[0] ?? '', 'conversation')
    // Поздний итог отрезанного хода - лишний.
    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'cut', total_cost_usd: 0 })
    // Фоновый агент кончился, CLI начал новый ход сам (ходом он становится со следующей строки).
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    receive(runtime, fake, { type: 'system', subtype: 'status', status: 'requesting' })

    expect(runtime.meta.status).toBe('running')

    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'done', total_cost_usd: 0 })

    expect(runtime.meta.status).toBe('idle')
  })
})

describe('отложенный перезапуск', () => {
  it('ответ на последний вопрос освобождает разговор - следующий ход идёт в новый процесс', async () => {
    const runtime = makeRuntime({ value: true })
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))
    askPermission(runtime, first, 'r1')
    finishTurn(runtime)
    runtime.restartSession()

    expect(first.stop).not.toHaveBeenCalled()

    runtime.respond('r1', { kind: 'permission', decision: { behavior: 'allow' } })
    await runtime.send(msg('next'))

    expect(first.stop).toHaveBeenCalled()
    expect(second.texts).toEqual(['next'])
  })

  it('фоновая команда держит перезапуск до конца хода, который CLI начал о её отчёте', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('check'))
    startBackgroundCommand(runtime, fake)
    finishTurn(runtime)
    runtime.restartSession()

    expect(fake.stop).not.toHaveBeenCalled()

    receive(runtime, fake, {
      type: 'system',
      subtype: 'task_notification',
      task_id: 'sh-1',
      tool_use_id: 'b1',
      status: 'completed',
    })

    // Отчёт пришёл, но CLI ещё разбудит агента о нём: перезапуск ждёт этого хода.
    expect(fake.stop).not.toHaveBeenCalled()

    finishTurn(runtime)

    expect(fake.stop).toHaveBeenCalled()
  })

  it('будильник агента держит сон и перезапуск, пока CLI не начнёт ход по нему', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const dueAt = Date.now() + IDLE_SLEEP_MS * 2

    nextProcess(fake)
    await runtime.send(msg('wait for the check'))
    receive(runtime, fake, {
      type: 'assistant',
      message: {
        id: 'm1',
        content: [
          { type: 'tool_use', id: 'wk', name: 'ScheduleWakeup', input: { prompt: 'go on' } },
        ],
      },
    })
    receive(runtime, fake, {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'wk', content: 'Next wakeup' }] },
      tool_use_result: { scheduledFor: dueAt },
    })
    receive(runtime, fake, { type: 'result', num_turns: 2, result: 'waiting', total_cost_usd: 0 })
    runtime.restartSession()
    await vi.advanceTimersByTimeAsync(IDLE_SLEEP_MS * 1.5)

    expect(fake.stop).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(IDLE_SLEEP_MS)
    // Будильник сработал: CLI сам начал ход и кончил его - отложенный перезапуск проходит.
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'awake', total_cost_usd: 0 })

    expect(fake.stop).toHaveBeenCalled()
  })

  it('переезд на аккаунт фоновую команду не ждёт: гасит, говорит о ней и велит продолжить', async () => {
    const runtime = makeRuntime({ value: true })
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('check'))
    startBackgroundCommand(runtime, first)
    finishTurn(runtime)
    first.stop.mockImplementationOnce(() => {
      sessionOf(first).handleExit(null, '')

      return Promise.resolve()
    })

    const carryOn = new CarryOnDesk({
      runtimeOf: () => runtime,
      refusedUntil: () => null,
      noteRefusal: () => undefined,
      noteAnswered: () => undefined,
    })

    new AccountMoves({
      runtimes: () => [runtime],
      currentAccount: () => 'acc-b',
      carryOn,
    }).followCurrent()
    await vi.waitFor(() => expect(second.texts).toHaveLength(1))

    expect(first.stop).toHaveBeenCalled()
    expect(second.texts[0]).toContain('reason="restart"')
    expect(runtime.feed.builder.items).toContainEqual(
      expect.objectContaining({
        code: 'command-lost',
        detail: 'Run final full project check',
        subject: 'restarted',
      }),
    )
  })

  it('процесс, который гасится, доживает до конца, прежде чем экран MCP поднимет новый', async () => {
    const runtime = makeRuntime({ value: true })
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))
    first.stop.mockImplementationOnce(() => {
      sessionOf(first).handleExit(null, '')

      return Promise.resolve()
    })
    runtime.forceStop()
    await runtime.prepareSession()

    expect(runtime.meta.status).toBe('idle')
    expect(claudeOf(runtime).process).toBe(second)
  })
})

describe('окно контекста поменяли в Settings (ADR 0267)', () => {
  const FULL = 1_000_000
  const HALF = 500_000

  /** Итог хода, в котором CLI назвал окно модели. */
  const turnEnd = (model: number) => ({
    type: 'result',
    num_turns: 1,
    result: 'done',
    total_cost_usd: 0,
    usage: { iterations: [{ input_tokens: 40_000 }] },
    modelUsage: { m: { contextWindow: model } },
  })

  /** Разговор, прошедший ход на окне в миллион, и пульт, которым меняют настройку. */
  const talked = async (model = FULL) => {
    const chosen = { window: FULL as number | null }
    const runtime = makeRuntime({ value: true }, chosen)
    const first = fakeProcess()
    const second = fakeProcess()
    const desk = new PanelDesk(
      {
        runtime: () => runtime,
        getState: () => ({ conversations: [runtime.meta], models: [] }),
      } as unknown as ClaudeService,
      () => Promise.resolve(''),
    )

    first.replies['get_context_usage'] = { totalTokens: 40_000, maxTokens: Math.min(FULL, model) }
    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))
    sessionOf(first).state.askedWindow = FULL
    // Процесс, который гасят, закрывается чуть позже - как настоящий.
    first.stop.mockImplementationOnce(async () => {
      await Promise.resolve()
      desk.exited(runtime, first as unknown as CliProcess)
    })

    const pick = (window: number | null) => {
      chosen.window = window
      desk.contextWindowChanged()
    }

    return {
      runtime,
      first,
      second,
      desk,
      pick,
      end: () => receive(runtime, first, turnEnd(model)),
    }
  }

  const windowOf = (runtime: ConversationRuntime) => runtime.meta.usage.contextWindow

  it('свободный чат меняет процесс сразу, счётчик - тоже, разговор тот же', async () => {
    const { runtime, first, second, pick, end } = await talked()

    end()
    await vi.waitFor(() => expect(windowOf(runtime)).toBe(FULL))
    pick(HALF)

    expect(first.stop).toHaveBeenCalledTimes(1)
    expect(windowOf(runtime)).toBe(HALF)

    await runtime.send(msg('go on'))

    expect(second.texts).toEqual(['go on'])
    expect(runtime.meta.sessionId).toBe('s1')
  })

  it('идущий ход не рвётся: процесс меняется после него, поздний ответ старого - не в счёт', async () => {
    const { runtime, first, second, pick, end } = await talked()

    pick(HALF)
    expect(first.stop).not.toHaveBeenCalled()

    end()
    expect(first.stop).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(windowOf(runtime)).toBe(HALF))
    await Promise.resolve()
    expect(windowOf(runtime)).toBe(HALF)

    await runtime.send(msg('go on'))
    expect(second.texts).toEqual(['go on'])
  })

  it('вопрос к человеку и фоновая команда держат процесс, пока не кончатся', async () => {
    const { runtime, first, pick } = await talked()

    startBackgroundCommand(runtime, first)
    askPermission(runtime, first, 'r1')
    finishTurn(runtime)
    pick(HALF)
    expect(first.stop).not.toHaveBeenCalled()

    runtime.respond('r1', { kind: 'permission', decision: { behavior: 'allow' } })
    expect(first.stop).not.toHaveBeenCalled()

    receive(runtime, first, {
      type: 'system',
      subtype: 'task_notification',
      task_id: 'sh-1',
      tool_use_id: 'b1',
      status: 'completed',
    })
    finishTurn(runtime)
    expect(first.stop).toHaveBeenCalledTimes(1)
  })

  it('вопрос сбоку держит процесс до ответа', async () => {
    const { runtime, first, pick, end } = await talked()

    end()

    const release = runtime.recycle.holdForErrand()

    pick(HALF)
    expect(first.stop).not.toHaveBeenCalled()

    release()
    expect(first.stop).toHaveBeenCalledTimes(1)
  })

  it('счётчик не обещает больше окна модели, а «как решит Claude Code» заранее не угадывает', async () => {
    const { runtime, pick, end } = await talked(200_000)

    end()
    await vi.waitFor(() => expect(windowOf(runtime)).toBe(200_000))
    pick(HALF)
    expect(windowOf(runtime)).toBe(200_000)
    pick(150_000)
    expect(windowOf(runtime)).toBe(150_000)
    pick(null)
    expect(windowOf(runtime)).toBe(150_000)
  })

  it('итог хода не раздвигает счётчик до окна модели, если выбрано меньше', async () => {
    const { runtime, first, end } = await talked()

    sessionOf(first).state.askedWindow = HALF
    first.replies['get_context_usage'] = {}
    end()

    expect(windowOf(runtime)).toBe(HALF)
  })

  it('сон ничего не меняет: цифру CLI наша не перебивает, пока настройка прежняя', async () => {
    const { runtime, first, desk, end } = await talked()

    first.replies['get_context_usage'] = { totalTokens: 40_000, maxTokens: 250_000 }
    end()
    await vi.waitFor(() => expect(windowOf(runtime)).toBe(250_000))
    desk.exited(runtime, first as unknown as CliProcess)

    expect(windowOf(runtime)).toBe(250_000)
  })
})

describe('сообщение', () => {
  it('замечание к плану с картинкой уходит сообщением, отказ отсылает к нему', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('plan it'))
    askPermission(runtime, fake, 'p1', { name: 'ExitPlanMode', input: { plan: 'Step 1' } })
    await runtime.send({ text: 'like this', images: [{ mediaType: 'image/png', data: 'AAAA' }] })

    expect(fake.texts).toEqual(['plan it', 'like this'])
    expect(fake.imageCounts).toEqual([0, 1])
    expect(fake.answers).toEqual([{ behavior: 'deny', message: PLAN_ANSWERED_IN_CHAT }])
  })

  it('команда «/» не забирает вывод «!»: он едет с ближайшим обычным сообщением', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const takeContext = vi
      .spyOn(claudeOf(runtime).shells, 'takeContext')
      .mockReturnValue('<bash-input>ls</bash-input>')

    nextProcess(fake)
    await runtime.send(msg('/compact'))

    expect(fake.texts).toEqual(['/compact'])
    expect(takeContext).not.toHaveBeenCalled()

    finishTurn(runtime)
    await runtime.send(msg('what now'))

    expect(fake.texts[1]).toBe('<bash-input>ls</bash-input>\n\nwhat now')
  })
})

describe('контекст разговора', () => {
  it('окно известно с начала первого хода, а не с его конца', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    fake.replies['get_context_usage'] = { totalTokens: 41_000, maxTokens: 1_000_000 }
    nextProcess(fake)
    await runtime.send(msg('build a game'))
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })

    expect(fake.control).toHaveBeenCalledWith({ subtype: 'get_context_usage' })
    await vi.waitFor(() =>
      expect(runtime.meta.usage).toMatchObject({ contextTokens: 41_000, contextWindow: 1_000_000 }),
    )

    // Дальше по ходу занятое растёт по ответам модели, окно остаётся.
    receive(runtime, fake, {
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        model: 'claude-opus-5-5',
        usage: { input_tokens: 5, cache_read_input_tokens: 90_000 },
      },
    })

    expect(runtime.meta.usage).toMatchObject({ contextTokens: 90_005, contextWindow: 1_000_000 })
  })

  it('окно в итоге хода - модели разговора, а не субагента с окном пошире', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('build a game'))
    receive(runtime, fake, {
      type: 'system',
      subtype: 'init',
      session_id: 's1',
      model: 'main-model',
    })
    receive(runtime, fake, {
      type: 'result',
      num_turns: 1,
      result: 'done',
      total_cost_usd: 0,
      usage: { iterations: [{ input_tokens: 10, cache_read_input_tokens: 20_000 }] },
      modelUsage: {
        'main-model': { contextWindow: 200_000 },
        'agent-model': { contextWindow: 1_000_000 },
      },
    })

    expect(runtime.meta.usage).toMatchObject({ contextTokens: 20_010, contextWindow: 200_000 })
  })
})

describe('конец хода', () => {
  it('/compact первым сообщением свежего процесса заканчивает ход, и очередь уходит', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('/compact'))
    await runtime.enqueue(msg('next'))

    for (const line of compactLines(fake.uuids[0] ?? '')) receive(runtime, fake, line)

    expect(runtime.meta.status).toBe('idle')
    expect(runtime.meta.stopRequestedAt).toBeNull()
    expect(claudeOf(runtime).feed.builder.items.at(-1)).toMatchObject({
      kind: 'turn',
      costUsd: 0.01004223,
    })
    await vi.waitFor(() => expect(fake.texts).toEqual(['/compact', 'next']))
  })

  it('/compact кончает ход и без отметок CLI - по имени команды и uuid в итоге', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('/compact'))

    const lines = compactLines(fake.uuids[0] ?? '').filter(
      (line) => (line as { type: string }).type !== 'command_lifecycle',
    )

    for (const line of lines) receive(runtime, fake, line)

    expect(runtime.meta.status).toBe('idle')
  })

  it('закрыли вкладку - коннекторам конец разговора; выходит вся IDE - нет: разговор вернётся', () => {
    for (const [ideQuits, ended] of [
      [false, 1],
      [true, 0],
    ] as const) {
      const runtime = makeRuntime({ value: true })
      const end = vi.fn()

      runtime.attachConnectors({ idle: vi.fn(), end })
      void runtime.dispose({ ideQuits })
      expect(end).toHaveBeenCalledTimes(ended)
    }
  })

  it('работа встала - коннекторы узнают сразу; пока работает фоновый флот - нет', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const idle = vi.fn()
    const result = { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 }

    runtime.attachConnectors({ idle, end: vi.fn() })
    nextProcess(fake)
    await runtime.send(msg('hello'))
    expect(idle).not.toHaveBeenCalled()

    receive(runtime, fake, result)
    expect(idle).toHaveBeenCalledOnce()

    await runtime.send(msg('review'))
    receive(runtime, fake, {
      type: 'assistant',
      message: { id: 'm1', content: [{ type: 'tool_use', id: 'w1', name: 'Workflow', input: {} }] },
    })
    receive(runtime, fake, {
      type: 'system',
      subtype: 'task_started',
      task_id: 'wf-1',
      tool_use_id: 'w1',
      task_type: 'local_workflow',
    })
    receive(runtime, fake, {
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: 'w1', content: 'Workflow launched in background.' },
        ],
      },
    })
    receive(runtime, fake, result)
    expect(idle).toHaveBeenCalledOnce()

    receive(runtime, fake, {
      type: 'system',
      subtype: 'task_notification',
      task_id: 'wf-1',
      status: 'completed',
    })
    // Флот отчитался между ходами: CLI сейчас разбудит агента - курсор агента ещё нужен.
    expect(idle).toHaveBeenCalledOnce()

    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    receive(runtime, fake, result)
    expect(idle).toHaveBeenCalledTimes(2)
  })

  it('остановленный ход кончается исходом interrupted, следующий ход его снимает', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    runtime.interrupt()
    receive(runtime, fake, { type: 'result', num_turns: 1, result: '', total_cost_usd: 0 })

    expect(runtime.meta.status).toBe('idle')
    expect(runtime.meta.outcome).toBe('interrupted')

    await runtime.send(msg('again'))

    expect(runtime.meta.outcome).toBe('done')

    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 })

    expect(runtime.meta.outcome).toBe('done')
  })

  it('новый ход продолжает работу, оборванную уходом IDE, - кто бы его ни начал (ADR 0165)', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    runtime.update({ cutShort: 'due' })
    runtime.noteContinueOffered()

    expect(runtime.meta.cutShort).toBe('offered')

    nextProcess(fake)
    await runtime.send(msg('Продолжай'))

    expect(runtime.meta.cutShort).toBeUndefined()

    // Окно опоздало с отметкой: снятое не возвращается.
    runtime.noteContinueOffered()

    expect(runtime.meta.cutShort).toBeUndefined()
  })

  it('уход IDE посреди хода пишется оборванным, и гаснущая сессия этого не снимает', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    runtime.noteCutShort()

    // Свободный разговор уход IDE не обрывает.
    expect(runtime.meta.cutShort).toBeUndefined()

    await runtime.send(msg('hello'))
    runtime.noteCutShort()

    expect(runtime.meta.cutShort).toBe('due')

    void runtime.dispose()
    // Последние строки гаснущей сессии: ход, который ещё идёт, - не новый.
    runtime.syncStatus()
    receive(runtime, fake, { type: 'result', num_turns: 1, result: '', total_cost_usd: 0 })

    expect(runtime.meta.cutShort).toBe('due')
  })

  it('пустой итог свежего процесса без нашего сообщения - рукопожатие, ход идёт', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    receive(runtime, fake, { type: 'result', num_turns: 0, result: '', is_error: false })

    expect(runtime.meta.status).toBe('running')

    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 })

    expect(runtime.meta.status).toBe('idle')
  })

  it('команда хода кончилась, а итога нет - ход закрывается без него', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))

    const command = fake.uuids[0] ?? ''

    receive(runtime, fake, lifecycle(command, 'started'))
    receive(runtime, fake, lifecycle(command, 'completed'))

    expect(runtime.meta.status).toBe('running')

    await vi.advanceTimersByTimeAsync(COMMAND_RESULT_GRACE_MS + 1)

    expect(runtime.meta.status).toBe('idle')
  })

  it('итог перед отметкой закрывает ход один раз: отметка после него ничего не трогает', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))

    const command = fake.uuids[0] ?? ''

    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 })
    receive(runtime, fake, lifecycle(command, 'completed'))
    await runtime.send(msg('again'))
    await vi.advanceTimersByTimeAsync(COMMAND_RESULT_GRACE_MS + 1)

    // Отметка прошлого хода не закрывает новый.
    expect(runtime.meta.status).toBe('running')
  })

  it('сообщение посреди хода, кончившись, ход не закрывает', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('first'))
    await runtime.send(msg('and also this'))
    receive(runtime, fake, lifecycle(fake.uuids[1] ?? '', 'completed'))
    await vi.advanceTimersByTimeAsync(COMMAND_RESULT_GRACE_MS + 1)

    expect(fake.texts).toEqual(['first', 'and also this'])
    expect(runtime.meta.status).toBe('running')
  })

  it('процесс, умерший посреди /compact, - вышел, а не «не поднялся»', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('/compact'))
    receive(runtime, fake, lifecycle(fake.uuids[0] ?? '', 'started'))
    sessionOf(fake).handleExit(1, 'boom')

    expect(claudeOf(runtime).feed.builder.items.at(-1)).toMatchObject({
      kind: 'notice',
      code: 'process-exited',
    })
  })
})

describe('процесс не поднялся', () => {
  it('сбой подготовки - сообщение ждёт в очереди, ход не висит, причина во вкладке', async () => {
    const runtime = makeRuntime({ value: true })

    vi.mocked(openClaudeSession).mockRejectedValueOnce(new Error('ENOSPC'))
    await runtime.send(msg('hello'))

    expect(runtime.turnActive).toBe(false)
    expect(runtime.meta.queue.map((item) => item.text)).toEqual(['hello'])
    expect(runtime.meta.error).toBe('start-failed')
  })
})

describe('«готово» - когда работа встала целиком', () => {
  /** Сколько раз разговор позвал «ход закончен». */
  const doneCalls = (onCall: ReturnType<typeof vi.fn>) =>
    onCall.mock.calls.filter(([, reason]) => reason === 'turnDone').length

  it('фоновая команда: ход, который её поднял, не зовёт; зовёт ход, которым CLI разбудил агента', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const onCall = vi.spyOn(runtime.host, 'onCall')
    const lines = recorded('__fixtures__/background-command.ndjson')
    const firstEnd = lines.findIndex((line) => line['type'] === 'result')
    const woken = lines.findLastIndex((line) => line['subtype'] === 'init')

    nextProcess(fake)
    await runtime.send(msg('render'))

    for (const line of lines.slice(0, firstEnd + 1)) receive(runtime, fake, line)

    expect(doneCalls(onCall)).toBe(0)
    expect(runtime.meta).toMatchObject({ status: 'idle', backgroundWork: true })
    expect(runtime.meta.workStartedAt).not.toBeNull()
    // Промежуточный ход подписан цифрой CLI, а не временем всего запроса.
    expect(
      claudeOf(runtime).feed.builder.items.findLast((item) => item.kind === 'turn'),
    ).toMatchObject({
      durationMs: lines[firstEnd]?.['duration_ms'],
    })

    // Команда кончилась: до хода, которым CLI будит агента, вкладка не мигает «готово».
    for (const line of lines.slice(firstEnd + 1, woken)) receive(runtime, fake, line)

    expect(runtime.meta.backgroundWork).toBe(true)

    for (const line of lines.slice(woken)) receive(runtime, fake, line)

    expect(doneCalls(onCall)).toBe(1)
    expect(runtime.meta).toMatchObject({
      status: 'idle',
      backgroundWork: false,
      workStartedAt: null,
    })
  })

  it('фоновую команду остановил человек: CLI агента не будит - тишина, вкладка свободна после паузы', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const onCall = vi.spyOn(runtime.host, 'onCall')

    nextProcess(fake)
    await runtime.send(msg('render'))

    for (const line of recorded('__fixtures__/background-stopped.ndjson')) {
      receive(runtime, fake, line)
    }

    expect(runtime.meta.backgroundWork).toBe(true)

    await vi.advanceTimersByTimeAsync(BACKGROUND_WAKE_GRACE_MS)

    expect(runtime.meta).toMatchObject({
      status: 'idle',
      backgroundWork: false,
      workStartedAt: null,
    })
    expect(doneCalls(onCall)).toBe(0)
  })

  it('наблюдатель Monitor: каждое событие - ход без зова, «готово» один раз, когда он кончился', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const onCall = vi.spyOn(runtime.host, 'onCall')
    const lines = recorded('../feed/__fixtures__/monitor.ndjson')
    const ended = lines.findIndex((line) => line['subtype'] === 'task_notification')

    nextProcess(fake)
    await runtime.send(msg('watch'))

    for (const line of lines.slice(0, ended)) receive(runtime, fake, line)

    expect(doneCalls(onCall)).toBe(0)
    expect(runtime.meta.backgroundWork).toBe(true)

    for (const line of lines.slice(ended)) receive(runtime, fake, line)

    expect(doneCalls(onCall)).toBe(1)
    expect(runtime.meta.backgroundWork).toBe(false)
  })

  it('будильник агента: ход, который его поставил, не зовёт; зовёт ход, которым он сработал', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const onCall = vi.spyOn(runtime.host, 'onCall')

    nextProcess(fake)
    await runtime.send(msg('check the deploy later'))
    receive(runtime, fake, {
      type: 'assistant',
      message: {
        id: 'm1',
        content: [
          { type: 'tool_use', id: 'wk', name: 'ScheduleWakeup', input: { prompt: 'go on' } },
        ],
      },
    })
    receive(runtime, fake, {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'wk', content: 'Next wakeup' }] },
      tool_use_result: { scheduledFor: Date.now() + 60_000 },
    })
    receive(runtime, fake, { type: 'result', num_turns: 2, result: 'waiting', total_cost_usd: 0 })

    expect(doneCalls(onCall)).toBe(0)
    expect(runtime.meta.backgroundWork).toBe(true)

    await vi.advanceTimersByTimeAsync(60_000)
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'deployed', total_cost_usd: 0 })

    expect(doneCalls(onCall)).toBe(1)
  })

  it('режим Auto: отчёт агента сообщением и уведомление вдогонку - пустой подъём CLI вкладку не трогает', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()
    const onCall = vi.spyOn(runtime.host, 'onCall')
    // Настоящая запись CLI 2.1.331 в режиме Auto: агент и два его продолжения, каждый отчёт -
    // сообщением SubagentHandback, в конце - подъём на уведомление без шагов.
    const lines = recorded('../feed/__fixtures__/agent-handback.ndjson')
    const emptyWake = lines.findLastIndex((line) => line['subtype'] === 'init')
    const turns = () => claudeOf(runtime).feed.builder.items.filter((item) => item.kind === 'turn')

    nextProcess(fake)
    await runtime.send(msg('probe'))

    for (const line of lines.slice(0, emptyWake)) receive(runtime, fake, line)

    const settled = { turns: turns().length, turnStartedAt: runtime.meta.turnStartedAt }

    expect(doneCalls(onCall)).toBe(1)
    expect(runtime.meta).toMatchObject({
      status: 'idle',
      backgroundWork: false,
      workStartedAt: null,
    })

    for (const line of lines.slice(emptyWake)) receive(runtime, fake, line)

    // Хода не было: ни итога «Worked 0.0s», ни второго «готово», ни метки нового хода, которая
    // погасила бы свет вкладки.
    expect(turns()).toHaveLength(settled.turns)
    expect(doneCalls(onCall)).toBe(1)
    expect(runtime.meta).toMatchObject({
      status: 'idle',
      turnStartedAt: settled.turnStartedAt,
      workStartedAt: null,
    })
  })

  it('ход, который CLI начал сам, идёт со следующей строки, а умерший на init процесс застаёт его идущим', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 })
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })

    expect(runtime.meta.status).toBe('idle')

    receive(runtime, fake, { type: 'system', subtype: 'status', status: 'requesting' })

    expect(runtime.meta.status).toBe('running')

    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'woke', total_cost_usd: 0 })
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    sessionOf(fake).handleExit(1, 'boom')

    expect(claudeOf(runtime).feed.builder.items.at(-1)).toMatchObject({
      kind: 'notice',
      code: 'process-exited',
      detail: 'boom',
    })
  })

  it('вопрос разрешения сразу за init хода, который CLI начал сам, застаёт ход идущим - Stop его останавливает', async () => {
    const runtime = makeRuntime({ value: true })
    const fake = fakeProcess()

    nextProcess(fake)
    await runtime.send(msg('hello'))
    receive(runtime, fake, { type: 'result', num_turns: 1, result: 'hi', total_cost_usd: 0 })
    receive(runtime, fake, { type: 'system', subtype: 'init', session_id: 's1' })
    askPermission(runtime, fake, 'r1')

    expect(runtime.meta).toMatchObject({ status: 'waiting', pending: { kind: 'permission' } })

    runtime.interrupt()

    expect(fake.control).toHaveBeenCalledWith({ subtype: 'interrupt' })
  })
})

describe('признаки процесса', () => {
  /** Пустой итог без отметок: так свежий процесс отвечает на старт с --resume. */
  const startupResult = { type: 'result', subtype: 'success', is_error: false, num_turns: 0 }

  /** Первый процесс отработал ход и погашен; следующее сообщение поднимает второй. */
  const secondProcess = async (runtime: ConversationRuntime) => {
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))
    receive(runtime, first, { type: 'result', subtype: 'success', num_turns: 1, result: 'ok' })
    first.stop.mockImplementationOnce(() => {
      sessionOf(first).handleExit(null, '')

      return Promise.resolve()
    })
    runtime.forceStop()
    await runtime.send(msg('again'))

    return { first, second }
  }

  it('новый процесс начинает свежим: его рукопожатие не кончает ход, итог после - кончает', async () => {
    const runtime = makeRuntime({ value: true })
    const { second } = await secondProcess(runtime)

    receive(runtime, second, startupResult)

    expect(runtime.meta.status).not.toBe('idle')

    receive(runtime, second, { type: 'result', subtype: 'success', num_turns: 1, result: 'ok' })

    expect(runtime.meta.status).toBe('idle')
  })

  it('отметка без итога у упавшего процесса не закрывает ход следующего', async () => {
    vi.useFakeTimers()

    const runtime = makeRuntime({ value: true })
    const first = fakeProcess()
    const second = fakeProcess()

    nextProcess(first)
    nextProcess(second)
    await runtime.send(msg('hello'))

    const command = first.uuids[0] ?? ''

    receive(runtime, first, lifecycle(command, 'started'))
    receive(runtime, first, lifecycle(command, 'completed'))
    sessionOf(first).handleExit(1, '')
    await runtime.send(msg('again'))

    expect(second.texts).toEqual(['again'])

    await vi.advanceTimersByTimeAsync(COMMAND_RESULT_GRACE_MS + 1)

    expect(runtime.meta.status).toBe('running')
  })

  it('имя от человека получает каждый процесс по разу, новый - заново', async () => {
    const runtime = makeRuntime({ value: true })

    runtime.update({ title: 'My tab', titleSource: 'user' })

    const { first, second } = await secondProcess(runtime)
    const renames = (fake: FakeProcess) =>
      fake.control.mock.calls.filter(([request]) => request.subtype === 'rename_session').length

    expect(renames(first)).toBe(1)
    await vi.waitFor(() => expect(renames(second)).toBe(1))
    receive(runtime, second, { type: 'result', subtype: 'success', num_turns: 1, result: 'ok' })
    await runtime.send(msg('third'))

    expect(renames(second)).toBe(1)
  })
})
