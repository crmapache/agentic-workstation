import { appendFileSync } from 'node:fs'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { KIMI_CAPABILITIES } from '@shared/panel-capabilities'
import type { ConversationCall } from '@shared/panel-prefs'

import { kimiAgent } from '../kimi/kimi-agent'
import { JsonFile } from '../storage/json-file'
import type { StoredPanel } from '../agents/panel/panel-state'
import { ORDINARY_POLICIES } from '../project-harness/__fixtures__/ordinary'
import { callsOf, fakeCalls, installFakeAgent } from '../providers/acp/__fixtures__/fake-acp-agent'
import type { StoredAcpAccount } from './acp-account'
import { AcpPanel } from './acp-panel'

/**
 * Свои ходы Kimi мимо ACP (ADR 0137) на настоящей панели без окна: поддельный `kimi acp` отвечает
 * по ACP, а журнал сессии, который Kimi пишет рядом, дописывает тест - строками той же формы, что
 * у Kimi 2.7 (kimi/__fixtures__/kimi-own-turns.jsonl).
 */

let dir = ''
let wire = ''
let panel: AcpPanel | null = null
const calls: ConversationCall[] = []

const WAIT = { timeout: 8000, interval: 50 }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-own-turns-'))
  await installFakeAgent(dir)
  calls.length = 0
})

afterEach(async () => {
  await panel?.shutdown()
  panel = null
  await rm(dir, { recursive: true, force: true })
})

const loadPanel = async () => {
  const root = join(dir, 'kimi-root')
  const agent = {
    ...kimiAgent(root),
    locate: () =>
      Promise.resolve({
        binary: join(dir, 'kimi'),
        version: '2.7.0',
        env: process.env as Record<string, string>,
      }),
  }

  panel = await AcpPanel.load(
    new JsonFile<StoredPanel>(join(dir, 'kimi.json')),
    { onState: () => undefined, onFeed: () => undefined, onCall: (call) => calls.push(call) },
    {
      agent,
      capabilities: KIMI_CAPABILITIES,
      root,
      harness: ORDINARY_POLICIES,
      version: '0.0.0',
      accountFile: new JsonFile<StoredAcpAccount>(join(root, 'account.json')),
    },
  )

  return panel
}

/** Строки журнала Kimi 2.7. */
const journal = {
  started: (task: string) =>
    JSON.stringify({
      type: 'task.started',
      agentId: 'main',
      info: { taskId: task, status: 'running' },
    }),
  terminated: (task: string) =>
    JSON.stringify({
      type: 'task.terminated',
      agentId: 'main',
      info: { taskId: task, status: 'completed' },
    }),
  report: (turnId: number, task: string) =>
    JSON.stringify({
      type: 'turn.prompt',
      agentId: 'main',
      input: [
        {
          type: 'text',
          text: `<notification id="task:${task}:completed" category="task" type="task.completed" source_kind="background_task" source_id="${task}">\nTitle: Background process completed\nSeverity: info\nWall time: 4.000 seconds\nStudio build completed.\n</notification>`,
        },
      ],
      origin: { kind: 'task', taskId: task, status: 'completed' },
      turnId,
      trigger: 'notify',
    }),
  person: (turnId: number, text: string) =>
    JSON.stringify({
      type: 'turn.prompt',
      agentId: 'main',
      input: [{ type: 'text', text }],
      origin: { kind: 'user' },
      turnId,
      trigger: 'normal',
    }),
  say: (turnId: number, text: string) =>
    JSON.stringify({
      type: 'context.append_loop_event',
      agentId: 'main',
      event: { type: 'content.part', turnId: String(turnId), part: { type: 'text', text } },
    }),
  bash: (turnId: number, command: string) =>
    JSON.stringify({
      type: 'context.append_loop_event',
      agentId: 'main',
      event: {
        type: 'tool.call',
        turnId: String(turnId),
        toolCallId: `tool_${turnId}`,
        name: 'Bash',
        args: { command },
        display: { kind: 'command', command },
      },
    }),
  result: (turnId: number, output: string) =>
    JSON.stringify({
      type: 'context.append_loop_event',
      agentId: 'main',
      event: { type: 'tool.result', toolCallId: `tool_${turnId}`, result: { output } },
    }),
  ended: (turnId: number) =>
    JSON.stringify({ type: 'turn.ended', agentId: 'main', turnId, reason: 'completed' }),
  /** Kimi спросил разрешения на команду: в журнале она целиком, в вопросе ACP - обрезана. */
  approval: (turnId: number, toolCallId: string, command: string) =>
    JSON.stringify({
      type: 'interaction.request',
      agentId: 'main',
      id: `approval_${toolCallId}`,
      kind: 'approval',
      toolCallId,
      request: {
        id: `approval_${toolCallId}`,
        agentId: 'main',
        turnId,
        toolCallId,
        toolName: 'Bash',
        action: `Running: ${command.slice(0, 40)}…`,
        display: { kind: 'command', command, cwd: '/p/a3', language: 'bash' },
      },
    }),
}

/** Kimi дописал журнал: строки - в конец файла, как пишет он сам. */
const write = (...lines: string[]) => appendFileSync(wire, `${lines.join('\n')}\n`)

/**
 * Журнал сессии разговора, как его завёл бы Kimi. id сессии - у разговора: процесс-каталог панели
 * тоже заводит сессии у поддельного агента, и чей номер первый, решает гонка.
 */
const journalOf = async (sessionId: string) => {
  const home = join(dir, 'kimi-root', 'home')
  const session = join(home, 'sessions', 'wd', sessionId)

  wire = join(session, 'agents', 'main', 'wire.jsonl')
  await mkdir(join(session, 'agents', 'main'), { recursive: true })
  await writeFile(wire, '')
  await writeFile(
    join(home, 'session_index.jsonl'),
    `${JSON.stringify({ sessionId, sessionDir: session, workDir: dir })}\n`,
  )
}

/** Разговор после первого хода клиента: сессия поднята, её журнал под наблюдением. */
const afterFirstTurn = async () => {
  const tabs = await loadPanel()
  const id = await tabs.openConversation(dir, {})
  const runtime = tabs.runtime(id)

  await runtime.send({ text: 'hello', images: [] })
  await vi.waitFor(() => expect(runtime.meta.outcome).toBe('done'), WAIT)
  await journalOf(runtime.meta.sessionId)

  return { tabs, id, runtime }
}

const textsOf = async (tabs: AcpPanel, id: string) =>
  (await tabs.getFeed(id)).items.flatMap((item) => {
    if (item.kind === 'assistant' || item.kind === 'user') return [`${item.kind}:${item.text}`]
    if (item.kind === 'notice') return [`notice:${item.code}:${item.subject ?? ''}`]
    if (item.kind === 'tool') return [`tool:${item.name}`]

    return [item.kind]
  })

describe('свои ходы Kimi мимо ACP', { timeout: 30_000 }, () => {
  it('отчёт фоновой задачи: вкладка работает, ход в ленте, конец со звуком; пока задача идёт - фон', async () => {
    const { tabs, id, runtime } = await afterFirstTurn()

    calls.length = 0
    write(journal.started('bash-1'))
    await vi.waitFor(() => expect(runtime.meta.backgroundWork).toBe(true), WAIT)

    write(journal.terminated('bash-1'), journal.report(2, 'bash-1'))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)

    write(journal.say(2, 'The build is done.'), journal.bash(2, 'npm run serve'))
    write(journal.result(2, 'Serving on 3028'), journal.ended(2))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)
    await vi.waitFor(
      () =>
        expect(calls).toEqual([
          { conversationId: id, reason: 'turnDone', at: expect.any(Number) as number },
        ]),
      WAIT,
    )

    expect(runtime.meta.backgroundWork).toBe(false)
    expect((await textsOf(tabs, id)).slice(-5)).toEqual([
      'turn',
      'notice:background-report:completed',
      'assistant:The build is done.',
      'tool:Bash',
      'turn',
    ])
  })

  it('сообщение во время своего хода Kimi ждёт в очереди вкладки и уходит после него', async () => {
    const { runtime } = await afterFirstTurn()

    write(journal.report(2, 'bash-1'))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)
    await runtime.send({ text: 'next', images: [] })

    expect(runtime.meta.queue.map((one) => one.text)).toEqual(['next'])

    write(journal.say(2, 'Done here.'), journal.ended(2))
    await vi.waitFor(async () => {
      expect(callsOf(await fakeCalls(dir), 'session/prompt')).toHaveLength(2)
    }, WAIT)
    await vi.waitFor(() => expect(runtime.meta.queue).toEqual([]), WAIT)
  })

  it('сообщение, которое Kimi поставил в свою очередь, держит вкладку до ответа на него', async () => {
    const { tabs, id, runtime } = await afterFirstTurn()

    // Свой ход Kimi начался в тот же миг, что ушло сообщение: IDE ещё не дочитала журнал.
    write(journal.report(2, 'bash-1'))
    await runtime.send({ text: 'so what?', images: [] })
    await vi.waitFor(async () => {
      expect(callsOf(await fakeCalls(dir), 'session/prompt')).toHaveLength(2)
    }, WAIT)

    write(journal.say(2, 'Report handled.'), journal.ended(2))
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(runtime.meta.status).toBe('running')

    write(journal.person(3, 'so what?'), journal.say(3, 'Here is the answer.'), journal.ended(3))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    expect(await textsOf(tabs, id)).toContain('assistant:Here is the answer.')
    expect(runtime.meta.outcome).toBe('done')
  })

  it('Stop своего хода Kimi перезапускает процесс: ход остановлен, разговор продолжается', async () => {
    const { tabs, id, runtime } = await afterFirstTurn()

    write(journal.started('bash-2'), journal.report(2, 'bash-1'), journal.say(2, 'Working.'))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)

    runtime.interrupt()
    await vi.waitFor(() => expect(runtime.meta.outcome).toBe('interrupted'), WAIT)

    expect(runtime.meta.status).toBe('idle')
    expect(runtime.meta.backgroundWork).toBe(false)
    expect(callsOf(await fakeCalls(dir), 'session/cancel')).toEqual([])
    expect((await textsOf(tabs, id)).at(-1)).toBe('notice:interrupted:')

    await runtime.send({ text: 'again', images: [] })
    await vi.waitFor(() => expect(runtime.meta.outcome).toBe('done'), WAIT)

    expect(callsOf(await fakeCalls(dir), 'session/resume')).toHaveLength(1)
  })

  it('«отправить сейчас» во время своего хода Kimi: процесс перезапускается, сообщение уходит сразу', async () => {
    const { tabs, id, runtime } = await afterFirstTurn()

    write(journal.report(2, 'bash-1'), journal.say(2, 'Working.'))
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)
    await runtime.enqueue({ text: 'urgent', images: [] })
    await tabs.actions.sendQueued(id, runtime.meta.queue[0]?.id ?? '')

    await vi.waitFor(async () => {
      expect(callsOf(await fakeCalls(dir), 'session/prompt')).toHaveLength(2)
    }, WAIT)
    await vi.waitFor(() => expect(runtime.meta.outcome).toBe('done'), WAIT)

    const calls = await fakeCalls(dir)

    expect(callsOf(calls, 'session/cancel')).toEqual([])
    expect(callsOf(calls, 'session/resume')).toHaveLength(1)
    expect(runtime.meta.queue).toEqual([])
    expect(await textsOf(tabs, id)).toContain('user:urgent')
  })

  it('вопрос разрешения без входа: команда целиком - из журнала Kimi, а не «Bash {}»', async () => {
    const { tabs, id, runtime } = await afterFirstTurn()
    const command =
      'rm -rf -- /tmp/pdf-doc.Yn4MB9 /var/folders/k9/T/pdf-doc-preview.JF379Y && pgrep -f pdf-doc'

    write(journal.approval(5, 'tool_rm', command))
    await runtime.send({ text: 'silent', images: [] })
    await vi.waitFor(() => expect(runtime.meta.pending?.kind).toBe('permission'), WAIT)

    const pending = runtime.meta.pending

    if (pending?.kind !== 'permission') throw new Error('нет вопроса разрешения')

    expect(pending.action).toEqual({ kind: 'command', command, description: '' })
    expect(pending.input).toEqual({ command, cwd: '/p/a3' })
    expect(pending.reason).toBe('')

    tabs.actions.respond(id, pending.requestId, {
      kind: 'permission',
      decision: { behavior: 'allow' },
    })
    await vi.waitFor(
      async () => expect(await textsOf(tabs, id)).toContain('assistant:Removed.'),
      WAIT,
    )
  })

  it('журнал о вопросе молчит - карточка несёт хотя бы слова агента о нём', async () => {
    const { runtime } = await afterFirstTurn()

    await runtime.send({ text: 'silent', images: [] })
    await vi.waitFor(() => expect(runtime.meta.pending?.kind).toBe('permission'), WAIT)

    const pending = runtime.meta.pending

    if (pending?.kind !== 'permission') throw new Error('нет вопроса разрешения')

    expect(pending.reason).toBe(
      'Requesting approval to Running: rm -rf -- /tmp/pdf-doc.Yn4MB9 /var/fold…',
    )
  })
})
