import { readFileSync } from 'node:fs'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ToolFeedItem } from '@shared/conversation-feed'

import type { CliMessage } from '../cli/cli-messages'
import { readAgentLaunch } from './agent-launch'
import { FeedBuilder } from './feed-builder'

const paths = vi.hoisted(() => ({ dirs: [] as string[] }))

vi.mock('../history/transcript-paths', () => ({
  transcriptDirs: () => Promise.resolve(paths.dirs),
}))

/**
 * Настоящая запись CLI 2.1.331: фоновый агент делает два вызова Bash и кончается, модель
 * продолжает его сообщением (SendMessage), он делает третий. События второго запуска - под id
 * SendMessage, строки агента - под id первого запуска.
 */
const lines = readFileSync(join(import.meta.dirname, '__fixtures__/agent-progress.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as CliMessage)

const LAUNCH_ID = 'toolu_014fSRL6LWKNrgc7R5EpHCFg'
const TASK_ID = 'abea0220046d35aa4'

/** Строка с вызовом SendMessage - с неё модель продолжает агента. */
const isSendMessage = (line: CliMessage) =>
  line.type === 'assistant' && JSON.stringify(line['message']).includes('"name":"SendMessage"')

/** Продолжение без первого запуска: так его видит лента, чья страница начинается ниже. */
const resumed = lines.slice(lines.findIndex(isSendMessage))
const startIndex = resumed.findIndex((line) => line.subtype === 'task_started') + 1

const feed = (builder: FeedBuilder, messages: readonly CliMessage[]) => {
  for (const message of messages) {
    if (message.type === 'result') builder.finishTurn(message, false)
    else builder.apply(message)
  }
}

const card = (builder: FeedBuilder) =>
  builder.items.find((item): item is ToolFeedItem => item.kind === 'tool' && item.id === TASK_ID)

/** Вызовы инструментов внутри карточки: что агент делал. */
const journalCalls = (builder: FeedBuilder, parent: string) =>
  builder.items
    .filter((item): item is ToolFeedItem => item.kind === 'tool' && item.parentToolUseId === parent)
    .map((item) => item.input['command'])

describe('строки продолженного агента без прежней карточки', () => {
  it('карточка встаёт под task_id и просит назвать первый запуск', () => {
    const builder = new FeedBuilder()

    feed(builder, resumed.slice(0, startIndex))

    expect(card(builder)).toMatchObject({ name: 'Agent', status: 'running' })
    expect(builder.agents.takeUnlinked()).toEqual([TASK_ID])
    // Один раз на продолжение: второй раз спрашивать некого.
    expect(builder.agents.takeUnlinked()).toEqual([])
  })

  it('связка пересаживает пришедшие строки в карточку', () => {
    const builder = new FeedBuilder()

    feed(builder, resumed)

    expect(journalCalls(builder, TASK_ID)).toEqual([])
    expect(journalCalls(builder, LAUNCH_ID)).toEqual(['echo two'])

    builder.agents.linkLaunch(TASK_ID, LAUNCH_ID)

    expect(journalCalls(builder, TASK_ID)).toEqual(['echo two'])
    expect(journalCalls(builder, LAUNCH_ID)).toEqual([])
    expect(card(builder)).toMatchObject({
      status: 'done',
      result: { text: 'DONE' },
      // Шаги из task_progress - словами CLI, а не одним именем инструмента.
      task: { steps: [{ kind: 'command', tool: 'Bash', activity: 'Running Print word two' }] },
    })
  })

  it('строки после связки сразу идут в карточку', () => {
    const builder = new FeedBuilder()

    feed(builder, resumed.slice(0, startIndex))
    builder.agents.linkLaunch(TASK_ID, LAUNCH_ID)
    feed(builder, resumed.slice(startIndex))

    expect(journalCalls(builder, TASK_ID)).toEqual(['echo two'])
    expect(
      builder.items.filter((item) => item.parentToolUseId === TASK_ID && item.kind === 'assistant'),
    ).not.toHaveLength(0)
  })

  it('карточка с прежним первым запуском в ленте связки не просит', () => {
    const builder = new FeedBuilder()

    feed(builder, lines)

    expect(builder.agents.takeUnlinked()).toEqual([])
    expect(journalCalls(builder, LAUNCH_ID)).toEqual([
      'echo one',
      'ls /tmp > /dev/null',
      'echo two',
    ])
  })

  it('после перезапуска процесса продолжение снова просит связку', () => {
    const builder = new FeedBuilder()

    feed(builder, resumed)
    builder.agents.takeUnlinked()
    builder.agents.linkLaunch(TASK_ID, LAUNCH_ID)
    builder.abortBackground('restarted')
    feed(builder, resumed.slice(0, startIndex))

    expect(builder.agents.takeUnlinked()).toEqual([TASK_ID])
  })
})

describe('первый запуск агента с диска', () => {
  let dir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'agent-launch-'))
    paths.dirs = [join(dir, 'project')]
  })

  afterEach(async () => {
    await rm(dir, { recursive: true })
  })

  const writeMeta = async (sessionId: string, agentId: string, meta: string) => {
    const folder = join(dir, 'project', sessionId, 'subagents')

    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, `agent-${agentId}.meta.json`), meta)
  }

  it('берёт toolUseId из сведений агента своего разговора, потом источника форка', async () => {
    await writeMeta('source', TASK_ID, JSON.stringify({ toolUseId: LAUNCH_ID }))

    await expect(readAgentLaunch('/p', ['own', 'source'], TASK_ID)).resolves.toBe(LAUNCH_ID)
  })

  it('нет файла, битый файл или чужое имя - null', async () => {
    await writeMeta('own', 'broken', '{')

    await expect(readAgentLaunch('/p', ['own'], TASK_ID)).resolves.toBeNull()
    await expect(readAgentLaunch('/p', ['own'], 'broken')).resolves.toBeNull()
    await expect(readAgentLaunch('/p', ['own'], '../escape')).resolves.toBeNull()
  })
})
