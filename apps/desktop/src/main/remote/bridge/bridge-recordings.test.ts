import { it, expect, describe, afterEach } from 'vitest'

import type { Recording } from '@shared/recordings'

import type { ConversationMessage } from '@agentic-workstation/remote-protocol/agent-messages'

import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { PROJECT_PATH, CONVERSATION_ID } from '../__fixtures__/fake-ide'
import type { LivePort } from './bridge-ports'

afterEach(stopBridges)

const FILM: Recording = {
  id: 'r1',
  projectPath: PROJECT_PATH,
  anchor: 'toolu_1',
  sources: ['browser'],
  title: `${PROJECT_PATH}/report.html`,
  host: 'renfe.com',
  startedAt: 1,
  durationMs: 5000,
  poster: [0, 3],
  isAvailable: true,
}

const liveOf = (films: Recording[]): LivePort => ({
  desk: { watch: () => () => undefined },
  shrink: (jpeg) => jpeg,
  recordings: {
    ofChat: () => films,
    projectOf: (id) => (id === 'alien' ? '/closed' : PROJECT_PATH),
    map: (id) =>
      Promise.resolve(id === 'r1' ? { durationMs: 5000, bytes: 3, segments: [[0, 0]] } : null),
    read: (id) => Promise.resolve(id === 'r1' ? new Uint8Array([1, 2, 3]) : null),
  },
})

describe('записи работы ИИ на телефоне (ADR 0311)', () => {
  it('список разговора без папок, карта и кусок файла; файла нет - null, а не сбой', async () => {
    const { ide, command } = bridgeSetup()

    ide.ports.live = liveOf([FILM])

    const listed = await command('recordings.list', { conversationId: CONVERSATION_ID })

    expect(listed).toMatchObject({
      ok: true,
      data: { recordings: [{ id: 'r1', anchor: 'toolu_1', isAvailable: true }] },
    })
    expect(JSON.stringify(listed)).not.toContain(PROJECT_PATH)
    expect(await command('recordings.map', { id: 'r1' })).toMatchObject({
      data: { map: { bytes: 3 } },
    })
    expect(await command('recordings.read', { id: 'r1', from: 0, to: 3 })).toMatchObject({
      data: { data: 'AQID' },
    })
    expect(await command('recordings.read', { id: 'gone', from: 0, to: 3 })).toMatchObject({
      ok: true,
      data: { data: null },
    })
    expect(await command('recordings.map', { id: 'alien' })).toMatchObject({ ok: false })
  })

  it('знак записей в состоянии разговора меняется вместе с ними', async () => {
    const { ide, say, next } = bridgeSetup()

    ide.ports.live = liveOf([FILM])
    say({ k: 'subscribe', conversationId: CONVERSATION_ID })

    const state: ConversationMessage = await next('conversation')

    expect(state.conversation.recordings).toBe('1.1.r1')
  })
})
