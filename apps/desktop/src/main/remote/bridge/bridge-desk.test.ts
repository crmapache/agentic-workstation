import { it, expect, describe, afterEach } from 'vitest'

import type { CapsuleView, CapsuleAction } from '@shared/computer'

import type { InventoryMessage } from '@agentic-workstation/remote-protocol/agent-messages'

import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { fakeDesk } from '../__fixtures__/fake-desk'
import { PERMISSION, PROJECT_PATH, conversationOf, CONVERSATION_ID } from '../__fixtures__/fake-ide'

afterEach(stopBridges)

const working: CapsuleView = {
  owner: { provider: 'claude', project: { name: 'secret-client', home: false } },
  state: 'working',
  activity: { kind: 'intent', text: `Open ${PROJECT_PATH}/report.html in Safari` },
  ask: null,
  call: null,
}

/** Капсула, которую тест двигает сам; нажатия пишутся, как у капсулы на Mac. */
const capsuleOf = (start: CapsuleView | null) => {
  const state = { view: start }
  const pressed: CapsuleAction[] = []
  const computer = {
    view: () => state.view,
    holding: () => (state.view ? 'c1' : null),
    control: (action: CapsuleAction) => {
      pressed.push(action)

      if (state.view && action === 'pause') state.view = { ...state.view, state: 'paused' }
      if (state.view && action === 'resume') state.view = { ...state.view, state: 'working' }
      if (action === 'stop') state.view = null

      return state.view
    },
  }

  return { state, pressed, computer }
}

describe('Computer Use с телефона (ADR 0259)', () => {
  it('капсула в списке машины: чья работа и что делает, без папок', async () => {
    const { ide, say, next } = bridgeSetup()
    const { computer } = capsuleOf(working)

    ide.ports.desk = fakeDesk({ computer })
    say({ k: 'inventory' })

    const inventory: InventoryMessage = await next('inventory')

    expect(inventory.desk).toEqual({
      tasks: 1,
      vault: 1,
      computer: {
        state: 'working',
        provider: 'claude',
        project: 'secret-client',
        said: 'Open {project}/report.html in Safari',
        inCall: false,
        conversationId: 'c1',
      },
    })
  })

  it('пауза, продолжение и стоп - кнопками капсулы; устаревшее нажатие и стоп в звонке - отказ', async () => {
    const { ide, command } = bridgeSetup()
    const capsule = capsuleOf(working)

    ide.ports.desk = fakeDesk({ computer: capsule.computer })

    expect(await command('computer.control', { action: 'pause', seen: 'working' })).toMatchObject({
      ok: true,
      data: { state: 'paused' },
    })
    // Телефон ещё видел работу, а на Mac уже пауза: второе нажатие - не просьба.
    expect(await command('computer.control', { action: 'pause', seen: 'ready' })).toMatchObject({
      ok: false,
      detail: 'computerMoved',
    })
    expect(await command('computer.control', { action: 'resume', seen: 'paused' })).toMatchObject({
      ok: true,
    })

    capsule.state.view = { ...working, call: { state: 'listening', muted: false } }
    expect(await command('computer.control', { action: 'stop', seen: 'working' })).toMatchObject({
      ok: false,
      detail: 'inCall',
    })

    capsule.state.view = working
    expect(await command('computer.control', { action: 'stop', seen: 'working' })).toMatchObject({
      ok: true,
      data: null,
    })
    expect(await command('computer.control', { action: 'stop', seen: 'working' })).toMatchObject({
      ok: false,
      detail: 'computerIdle',
    })
    expect(capsule.pressed).toEqual(['pause', 'resume', 'stop'])
  })

  it('просьба об экране: начать или не сейчас, и только пока она стоит (ADR 0322)', async () => {
    const { ide, command } = bridgeSetup()
    const capsule = capsuleOf({
      ...working,
      state: 'ready',
      activity: null,
      permit: {
        step: { kind: 'intent', text: 'Attach the report' },
        at: 1,
        startsAt: null,
        isCompact: false,
      },
    })

    ide.ports.desk = fakeDesk({ computer: capsule.computer })

    // Пауза и стоп - не ответ, а ответ с экрана, где просьбы не было, - не про неё.
    for (const args of [
      { action: 'pause', seen: 'asking' },
      { action: 'stop', seen: 'working' },
      { action: 'start', seen: 'working' },
    ] as const) {
      expect(await command('computer.control', args)).toMatchObject({
        ok: false,
        detail: 'computerMoved',
      })
    }

    expect(await command('computer.control', { action: 'start', seen: 'asking' })).toMatchObject({
      ok: true,
      data: { state: 'asking', said: 'Attach the report' },
    })
    expect(capsule.pressed).toEqual(['start'])

    capsule.state.view = working
    expect(await command('computer.control', { action: 'start', seen: 'asking' })).toMatchObject({
      ok: false,
      detail: 'computerMoved',
    })
  })

  it('IDE без стола - отказ своим словом, а не сбой', async () => {
    const { command } = bridgeSetup()

    expect(await command('computer.control', { action: 'stop', seen: 'working' })).toMatchObject({
      ok: false,
      detail: 'notSupported',
    })
  })
})

describe('вкладки и «разрешать и дальше» с телефона (ADR 0259)', () => {
  it('закрыть, форк и закрепить - теми же действиями панели, что у окна', async () => {
    const { ide, command } = bridgeSetup()

    expect(
      await command('conversation.fork', {
        conversationId: CONVERSATION_ID,
        beforeMessageId: null,
      }),
    ).toMatchObject({ ok: true, data: { conversationId: `${CONVERSATION_ID}-fork` } })
    expect(
      await command('conversation.pin', { conversationId: CONVERSATION_ID, pinned: true }),
    ).toMatchObject({ ok: true })
    expect(await command('conversation.close', { conversationId: CONVERSATION_ID })).toMatchObject({
      ok: true,
    })
    expect(ide.calls.slice(-3)).toEqual([
      { name: 'fork', args: [CONVERSATION_ID, null] },
      { name: 'pin', args: [CONVERSATION_ID, true] },
      { name: 'close', args: [CONVERSATION_ID] },
    ])
  })

  it('«и дальше» - allowAlways окна, и только там, где CLI его предложил', async () => {
    const { ide, command } = bridgeSetup()
    const respond = (requestId: string) =>
      command('conversation.respond', {
        conversationId: CONVERSATION_ID,
        requestId,
        decision: { kind: 'permission', allow: true, always: true },
      })

    ide.state.conversations = [
      conversationOf({ pending: PERMISSION, status: 'waiting', pendingCount: 1 }),
    ]
    expect(await respond(PERMISSION.requestId)).toMatchObject({ ok: true })
    expect(ide.calls.at(-1)?.args[2]).toEqual({
      kind: 'permission',
      decision: { behavior: 'allowAlways' },
    })

    const before = ide.calls.length

    ide.state.conversations = [
      conversationOf({
        pending: { ...PERMISSION, requestId: 'r2', alwaysKind: null },
        status: 'waiting',
        pendingCount: 1,
      }),
    ]
    expect(await respond('r2')).toMatchObject({ ok: false, detail: 'alwaysUnavailable' })
    expect(ide.calls).toHaveLength(before)
  })
})
