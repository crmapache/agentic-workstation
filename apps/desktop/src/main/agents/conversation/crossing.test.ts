import { it, vi, expect, describe } from 'vitest'

import type { PendingRequest } from '@shared/conversation'
import { sharedAccountId } from '@shared/shared-account'

import { WorkClock } from '../feed/work-clock'
import { freshConversation } from '../panel/panel-state'
import { ORDINARY_HARNESS } from '../../project-harness/__fixtures__/ordinary'
import type { AgentHost, AgentSession } from './agent-parts'
import { ConversationRuntime } from './conversation-runtime'
import type { Outgoing } from './outbox'

const SHARED = sharedAccountId('key')

/** Разговор ядра на подставной сессии: каждая помнит, что ей сказали и когда её погасили. */
const setUp = () => {
  const place = { account: '' }
  const sessions: { account: string; said: string[]; stopped: boolean; end: () => void }[] = []
  const events: string[] = []
  const host = {
    driver: {
      attach: () => ({
        feed: {
          builder: {
            items: [],
            work: new WorkClock(),
            hasBackgroundWork: false,
            hasBackgroundCommands: false,
            hasWakeup: false,
            addNotice: () => undefined,
            noteStopped: () => undefined,
            abortTurn: () => undefined,
            abortBackground: () => undefined,
          },
          ensureLoaded: () => Promise.resolve(),
          flush: () => undefined,
          schedule: () => undefined,
          dispose: () => undefined,
        },
        shells: { stopAll: () => undefined },
      }),
      setOptions: () => undefined,
      open: () => {
        const own = { account: place.account, said: [] as string[], stopped: false }
        const session = {
          epoch: sessions.length,
          steers: true,
          isAlive: true,
          isStopping: false,
          send: (message: Outgoing) => void own.said.push(message.text),
          answerInChat: (_held: unknown, message: Outgoing) =>
            void own.said.push(`answer ${message.text}`),
          interrupt: () => Promise.resolve(),
          dismiss: () => undefined,
          stop: async () => {
            session.isAlive = false
            events.push(`stopping ${own.account}`)
            await new Promise((resolve) => setTimeout(resolve, 20))
            own.stopped = true
            events.push(`stopped ${own.account}`)
            runtime.sessionEnded(session as unknown as AgentSession, null)
          },
          kill: () => undefined,
        }

        events.push(`open ${own.account}`)
        sessions.push(
          Object.assign(own, {
            end: () => {
              runtime.settleTurn({ interrupted: false, isError: false, usage: runtime.meta.usage })
              runtime.afterTurn(true)
            },
          }),
        )

        // Подъём настоящей сессии - секунды: выбрать другой аккаунт человек успевает.
        return new Promise((resolve) =>
          setTimeout(() => resolve(session as unknown as AgentSession), 10),
        )
      },
    },
    onChange: () => undefined,
    onCommands: () => undefined,
    thumbnail: () => '',
    accountId: () => place.account,
    harness: ORDINARY_HARNESS,
    onCall: () => undefined,
  } as unknown as AgentHost
  const runtime = new ConversationRuntime(
    freshConversation({
      id: 'c',
      projectPath: '/p',
      sessionId: 's',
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

  return {
    runtime,
    place,
    sessions,
    events,
    say: (text: string) => runtime.send({ text, images: [] }),
  }
}

describe('разговор и чужой аккаунт', () => {
  it('очередь сама на чужой аккаунт не уходит, а слова человека - уходят', async () => {
    const { runtime, place, sessions, say } = setUp()

    await say('one')
    await runtime.enqueue({ text: 'later', images: [] })
    place.account = SHARED
    runtime.restartSession()
    sessions[0]?.end()
    await new Promise((resolve) => setTimeout(resolve, 60))

    expect(sessions).toHaveLength(1)
    expect(runtime.meta.queue.map((one) => one.text)).toEqual(['later'])
    expect(runtime.outbox.isHeld).toBe(true)

    await say('now here')
    expect(sessions[1]).toMatchObject({ account: SHARED, said: ['now here'] })
  })

  it('слова посреди хода и ответ на вопрос прежнего аккаунта прежнему не достаются', async () => {
    const { runtime, place, sessions, say } = setUp()

    await say('one')
    runtime.hold({
      pending: { requestId: 'r', kind: 'permission' } as unknown as PendingRequest,
    })
    place.account = SHARED
    await say('do it this way')

    expect(sessions[0]?.said).toEqual(['one'])
    expect(runtime.meta.queue.map((one) => one.text)).toEqual(['do it this way'])
  })

  it('свободная вкладка сменила аккаунт: новая сессия - после того, как прежняя дописала', async () => {
    const { place, sessions, events, say } = setUp()

    await say('one')
    sessions[0]?.end()
    place.account = SHARED
    await say('two')

    expect(events).toEqual(['open ', 'stopping ', 'stopped ', `open ${SHARED}`])
    expect(sessions[1]?.said).toEqual(['two'])
  })

  it('аккаунт выбрали, пока сессия поднималась: сообщение уходит на выбранный', async () => {
    const { runtime, place, sessions } = setUp()
    const sent = runtime.send({ text: 'one', images: [] })

    await vi.waitFor(() => expect(sessions).toHaveLength(1), { interval: 1 })
    place.account = SHARED
    await sent

    expect(sessions.map(({ account, said }) => [account, said])).toEqual([
      ['', []],
      [SHARED, ['one']],
    ])
  })

  it('между своими аккаунтами всё по-прежнему: очередь идёт сама', async () => {
    const { runtime, place, sessions, say } = setUp()

    await say('one')
    await runtime.enqueue({ text: 'later', images: [] })
    place.account = '0123456789abcdef'
    runtime.restartSession()
    sessions[0]?.end()

    await vi.waitFor(() => expect(sessions[1]?.said).toEqual(['later']))
  })
})
