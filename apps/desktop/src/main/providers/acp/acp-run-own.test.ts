import { appendFileSync } from 'node:fs'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { journalPath } from '../run-stream/run-journal'
import type { CliMessage } from '../../claude/cli/cli-messages'
import type { CardAsk } from '../../scenarios/engine/run-mail'
import type { SessionSpec } from '../../scenarios/engine/scenario-session'
import { ScenarioSession } from '../../scenarios/engine/scenario-session'
import { BackgroundWork } from '../../scenarios/engine/stream-reading'
import { AcpRunProcess } from './acp-run-process'
import { journalFeed } from './acp-step-feed'
import { callsOf, fakeCalls, fakeRunHost, installFakeAgent } from './__fixtures__/fake-acp-agent'

/**
 * Свои ходы Kimi мимо ACP в прогоне (ADR 0137): поддельный `kimi acp` отвечает по ACP, журнал
 * сессии, который Kimi пишет рядом, дописывает тест - строками той же формы, что у Kimi 2.7.
 */

const SESSION = '5b1d7f0e-2a4c-4e8b-9c3d-7a6b5c4d3e2f'
const POLL = { timeout: 8000, interval: 50 }

let dir = ''
let wire = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-run-own-'))
  await installFakeAgent(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** Сессия движка на переводчике ACP поверх поддельного Kimi - и всё, что движок услышал. */
const session = (spec: Partial<SessionSpec> = {}) => {
  const heard: CliMessage[] = []
  const ended: CliMessage[] = []
  const errors: string[] = []
  const asks: CardAsk[] = []
  const seen = { signedOut: 0, released: 0, idled: 0 }
  let started = 0
  const engine = new ScenarioSession(
    (full, wires) =>
      new AcpRunProcess(fakeRunHost(dir, seen), full, { cwd: dir, projectPath: dir }, wires),
    {
      sessionId: SESSION,
      resume: false,
      model: '',
      effort: 'high',
      permissionMode: 'default',
      briefing: '',
      accountId: '',
      ...spec,
    },
    {
      onMessage: (message) => heard.push(message),
      onTurnStarted: () => (started += 1),
      onTurnEnded: (result) => ended.push(result),
      onAsk: (ask) => asks.push(ask),
      onWithdrawn: () => undefined,
      onError: (message) => errors.push(message),
      onCrashed: () => errors.push('crashed'),
    },
  )

  return { engine, heard, ended, errors, asks, seen, started: () => started }
}

/** Журнал сессии агента, как его завёл бы Kimi: поддельный агент называет первую `session_1`. */
const journalOf = async (sessionId = 'session_1') => {
  const home = join(dir, 'kimi-root', 'home')
  const folder = join(home, 'sessions', 'wd', sessionId)

  wire = join(folder, 'agents', 'main', 'wire.jsonl')
  await mkdir(join(folder, 'agents', 'main'), { recursive: true })
  await writeFile(wire, '')
  await writeFile(
    join(home, 'session_index.jsonl'),
    `${JSON.stringify({ sessionId, sessionDir: folder, workDir: dir })}\n`,
  )
}

const write = (...lines: object[]) =>
  appendFileSync(wire, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`)

const line = {
  started: (taskId: string, kind = 'process') => ({
    type: 'task.started',
    agentId: 'main',
    info: { taskId, kind, status: 'running' },
  }),
  terminated: (taskId: string) => ({
    type: 'task.terminated',
    agentId: 'main',
    info: { taskId, status: 'completed' },
  }),
  report: (turnId: number, taskId: string) => ({
    type: 'turn.prompt',
    agentId: 'main',
    input: [
      {
        type: 'text',
        text: `<notification id="task:${taskId}:completed" category="task" type="task.completed" source_kind="background_task" source_id="${taskId}">\nTitle: Background process completed\nSeverity: info\nWall time: 4.000 seconds\nStudio build completed.\n</notification>`,
      },
    ],
    origin: { kind: 'task', taskId, status: 'completed' },
    turnId,
    trigger: 'notify',
  }),
  person: (turnId: number, text: string) => ({
    type: 'turn.prompt',
    agentId: 'main',
    input: [{ type: 'text', text }],
    origin: { kind: 'user' },
    turnId,
    trigger: 'normal',
  }),
  say: (turnId: number, text: string) => ({
    type: 'context.append_loop_event',
    agentId: 'main',
    event: { type: 'content.part', turnId: String(turnId), part: { type: 'text', text } },
  }),
  ended: (turnId: number) => ({ type: 'turn.ended', agentId: 'main', turnId, reason: 'completed' }),
  /** Kimi спросил разрешения на команду: в журнале она целиком, в вопросе ACP - обрезана. */
  approval: (turnId: number, toolCallId: string, command: string) => ({
    type: 'interaction.request',
    agentId: 'main',
    id: `approval_${toolCallId}`,
    kind: 'approval',
    toolCallId,
    request: {
      turnId,
      toolCallId,
      toolName: 'Bash',
      action: `Running: ${command.slice(0, 40)}…`,
      display: { kind: 'command', command, cwd: dir, language: 'bash' },
    },
  }),
}

/** Прогон после первого хода: сессия у агента есть, её журнал под наблюдением. */
const afterFirstTurn = async () => {
  const run = session()

  run.engine.sendPrompt('look')
  await expect.poll(() => run.ended.length, POLL).toBe(1)
  await journalOf()

  return run
}

const results = (run: ReturnType<typeof session>) =>
  run.ended.map((result) => String(result['result']))

describe('свои ходы Kimi в прогоне', { timeout: 30_000 }, () => {
  it('ход по отчёту задачи - новый ход движка; задача, пока идёт, держит карточку', async () => {
    const run = await afterFirstTurn()
    const helpers = new BackgroundWork()

    write(line.started('bash-1'))
    await expect
      .poll(() => run.heard.some((one) => one.subtype === 'background_tasks_changed'), POLL)
      .toBe(true)
    for (const message of run.heard) helpers.read(message)

    expect(helpers.busy()).toBe(true)

    write(line.terminated('bash-1'), line.report(2, 'bash-1'), line.say(2, 'The build is done.'))
    write(line.ended(2))
    await expect.poll(() => run.ended.length, POLL).toBe(2)
    for (const message of run.heard) helpers.read(message)

    expect(helpers.busy()).toBe(false)
    // Первый ход начал прогон, второй - сам Kimi: движок слышит его началом без своего сообщения.
    expect(run.started()).toBe(1)
    expect(results(run)).toEqual(['Done.', 'The build is done.'])

    const feed = await journalFeed(journalPath(fakeRunHost(dir).journalDir, SESSION))

    expect(feed.find((item) => item.kind === 'notice')).toMatchObject({
      code: 'background-report',
      subject: 'completed',
      detail: 'Studio build',
    })
    run.engine.stop()
  })

  it('ход кончился, а фоновая задача идёт - работа не встала: вкладки агента ещё нужны (ADR 0273)', async () => {
    const run = await afterFirstTurn()

    expect(run.seen.idled).toBe(1)

    write(line.started('bash-1'))
    await expect
      .poll(() => run.heard.some((one) => one.subtype === 'background_tasks_changed'), POLL)
      .toBe(true)
    run.engine.sendPrompt('next')
    await expect.poll(() => run.ended.length, POLL).toBe(2)
    expect(run.seen.idled).toBe(1)

    write(line.terminated('bash-1'), line.report(3, 'bash-1'), line.say(3, 'Done.'), line.ended(3))
    await expect.poll(() => run.ended.length, POLL).toBe(3)
    expect(run.seen.idled).toBe(2)
    run.engine.stop()
  })

  it('сообщение прогона во время своего хода Kimi ждёт его конца и уходит следом', async () => {
    const run = await afterFirstTurn()

    write(line.report(2, 'bash-1'))
    await expect.poll(() => run.started(), POLL).toBe(1)
    run.engine.sendPrompt('next')
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(callsOf(await fakeCalls(dir), 'session/prompt')).toHaveLength(1)

    write(line.say(2, 'Handled.'), line.ended(2))
    await expect.poll(() => run.ended.length, POLL).toBe(3)

    expect(results(run)).toEqual(['Done.', 'Handled.', 'Done.'])
    run.engine.stop()
  })

  it('сообщение, которое Kimi поставил в свою очередь, - один ход до ответа на него', async () => {
    const run = await afterFirstTurn()

    // Свой ход Kimi начался в тот же миг, что ушло сообщение: журнал ещё не дочитан.
    write(line.report(2, 'bash-1'))
    run.engine.sendPrompt('so what?')
    await expect
      .poll(async () => callsOf(await fakeCalls(dir), 'session/prompt').length, POLL)
      .toBe(2)
    write(line.say(2, 'Report handled.'), line.ended(2))
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(run.ended).toHaveLength(1)

    write(line.person(3, 'so what?'), line.say(3, 'Here is the answer.'), line.ended(3))
    await expect.poll(() => run.ended.length, POLL).toBe(2)

    expect(results(run)).toEqual(['Done.', 'Here is the answer.'])
    run.engine.stop()
  })

  it('Stop своего хода Kimi: итог - отмена, процесс тихо заново, разговор продолжается', async () => {
    const run = await afterFirstTurn()

    write(line.report(2, 'bash-1'), line.say(2, 'Working.'))
    await expect.poll(() => run.started(), POLL).toBe(1)
    run.engine.interrupt()
    await expect.poll(() => run.ended.length, POLL).toBe(2)

    expect(run.ended[1]).toMatchObject({ is_error: true })
    expect(callsOf(await fakeCalls(dir), 'session/cancel')).toEqual([])

    run.engine.sendPrompt('again')
    await expect.poll(() => run.ended.length, POLL).toBe(3)

    expect(run.errors).toEqual([])
    expect(callsOf(await fakeCalls(dir), 'session/resume')).toHaveLength(1)
    run.engine.stop()
  })

  it('вопрос разрешения без входа: движок спрашивает о команде целиком - из журнала Kimi', async () => {
    const run = await afterFirstTurn()
    const command = 'rm -rf -- /tmp/pdf-doc.Yn4MB9 /var/folders/k9/T/pdf-doc-preview.JF379Y'

    write(line.approval(5, 'tool_rm', command))
    run.engine.sendPrompt('silent')
    await expect.poll(() => run.asks.length, POLL).toBe(1)

    expect(run.asks[0]).toMatchObject({ toolName: 'Bash', input: { command } })
    run.engine.answer(run.asks[0]?.requestId ?? '', true, '', {})
    await expect.poll(() => results(run).at(-1), POLL).toContain('Removed.')
  })
})
