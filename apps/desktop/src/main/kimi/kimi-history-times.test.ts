import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { kimiHistoryTimes } from './kimi-history-times'

let home = ''

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'kimi-times-'))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

/** Сообщение ролью user в журнале, как пишет его Kimi 2.7. */
const message = (text: string, time: number, agentId = 'main') =>
  JSON.stringify({
    type: 'context.append_message',
    agentId,
    message: { role: 'user', content: [{ type: 'text', text }], origin: { kind: 'user' } },
    time,
  })

describe('время сообщений Kimi из журнала', () => {
  it('по тексту куска, одинаковые - по порядку; чужое и неизвестное - null', async () => {
    const dir = join(home, 'sessions', 'wd', 's1')

    await mkdir(join(dir, 'agents', 'main'), { recursive: true })
    await writeFile(
      join(home, 'session_index.jsonl'),
      `${JSON.stringify({ sessionId: 's1', sessionDir: dir, workDir: '/p' })}\n`,
    )
    await writeFile(
      join(dir, 'agents', 'main', 'wire.jsonl'),
      [
        message('Go on', 1000),
        '{"type":"usage.record","agentId":"main","time":1500}',
        message('Check the page', 2000),
        message('Go on', 3000),
        message('Sub task', 3500, 'sub'),
      ].join('\n'),
    )

    const timeOf = await kimiHistoryTimes(home)('s1')

    expect(timeOf('Go on')).toBe(1000)
    expect(timeOf('Check the page')).toBe(2000)
    expect(timeOf('Go on')).toBe(3000)
    expect(timeOf('Go on')).toBeNull()
    expect(timeOf('Sub task')).toBeNull()
  })

  it('сессии в журнале нет - время не известно, без падения', async () => {
    const timeOf = await kimiHistoryTimes(home)('missing')

    expect(timeOf('anything')).toBeNull()
  })
})
