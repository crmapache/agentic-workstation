import { it, expect, describe } from 'vitest'

import type { ConversationOptions } from '@shared/claude'
import type { RewindOutcome } from '@shared/claude-rewind'
import type { SearchHit, AiSearchStep, AiSearchOutcome } from '@shared/claude-search'

import { conversation } from '../__fixtures__/conversation'
import type { ClaudeService } from '../../claude/claude-service'
import type { AsideListener } from '../../claude/panel/aside-desk'
import type { SearchDesk, FindRequest } from '../../claude/search/search-desk'
import { PanelCommands, restoreCodeBehindFork } from './panel-commands'
import type { CommandScope } from './phone-commands'
import { PHONE_HITS, PHONE_HIT_TEXT, runSearchCommand } from './search-commands'
import { ShellBridge } from './shell-bridge'

const UUID = '11111111-2222-4333-8444-555555555555'

type Wire = Record<string, unknown>

/** Разговоры двух проектов и всё, что команды просили у сервиса. */
const setup = (
  outcome: RewindOutcome | Error = { rewound: true, prefill: 'hi', filesFailed: null },
) => {
  const metas = [
    conversation({ title: '', titleSource: 'default' }),
    conversation({ id: 'c2', projectPath: '/other' }),
  ]
  const calls = {
    options: [] as [string, ConversationOptions][],
    carryOn: [] as string[],
    asked: [] as { conversationId: string; question: string; history: number }[],
    cancelled: [] as [string, string][],
    rewinds: [] as [string, string, string][],
  }
  const listeners: AsideListener[] = []
  const claude = {
    getState: () => ({ conversations: metas }),
    runtime: (id: string) => ({ meta: metas.find((meta) => meta.id === id) }),
    actions: {
      setOptions: (id: string, options: ConversationOptions) => calls.options.push([id, options]),
      previewRewind: () => Promise.resolve({ state: 'none' }),
      rewind: (id: string, uuid: string, scope: string) => {
        calls.rewinds.push([id, uuid, scope])

        return outcome instanceof Error
          ? Promise.reject(outcome)
          : Promise.resolve({ state: {}, outcome })
      },
    },
    panel: {
      carryOn: { cancel: (id: string) => calls.carryOn.push(id) },
      aside: {
        askFor: (
          conversationId: string,
          question: string,
          history: unknown[],
          listener: AsideListener,
        ) => {
          calls.asked.push({ conversationId, question, history: history.length })
          listeners.push(listener)

          return `ask-${listeners.length}`
        },
        cancel: (conversationId: string, askId: string) =>
          calls.cancelled.push([conversationId, askId]),
      },
    },
  }
  const delivered: string[] = []
  const bridge = new ShellBridge(
    { conversations: () => metas, held: () => [] },
    {
      deliver: (_id, messages) => delivered.push(...messages),
      inventoryChanged: () => undefined,
      push: () => undefined,
    },
  )
  const answers: Wire[] = []
  const scope = (deviceId = 'd1'): CommandScope => ({
    claude: claude as unknown as ClaudeService,
    bridge,
    projectPath: '/p',
    deviceId,
    answer: (message) => answers.push(JSON.parse(message) as Wire),
  })

  return { calls, listeners, answers, delivered, scope, panel: new PanelCommands() }
}

describe('вопрос сбоку с телефона', () => {
  it('ход и конец - тому, кто спросил, под его id; цепочку телефон присылает сам', async () => {
    const { calls, listeners, answers, scope, panel } = setup()
    const history = [{ question: 'q0', response: 'a0' }, { question: '', response: 'skip' }, 5]

    await panel.run(scope(), {
      type: 'sideQuestion',
      sessionId: 'c1',
      id: 'q1',
      question: ' why? ',
      history,
    })
    // Повтор после обрыва - тот же вопрос, второй раз не задаётся.
    await panel.run(scope(), { type: 'sideQuestion', sessionId: 'c1', id: 'q1', question: 'why?' })

    expect(calls.asked).toEqual([{ conversationId: 'c1', question: 'why?', history: 1 }])

    listeners[0]?.progress({
      type: 'system',
      status: 'api_retry',
      attempt: 2,
      max_retries: 10,
      retry_delay_ms: 500,
    })
    listeners[0]?.end({ state: 'answered', text: 'because', notice: 'n' })

    expect(answers).toEqual([
      {
        type: 'sideProgress',
        sessionId: 'c1',
        id: 'q1',
        status: 'api_retry',
        attempt: 2,
        maxRetries: 10,
        delayMs: 500,
      },
      {
        type: 'sideAnswer',
        sessionId: 'c1',
        id: 'q1',
        outcome: 'answered',
        text: 'because',
        notice: 'n',
      },
    ])
  })

  it('пустой - сразу пустой ответ; чужой проект - ничего; отменить можно только своё', async () => {
    const { calls, answers, scope, panel } = setup()

    await panel.run(scope(), { type: 'sideQuestion', sessionId: 'c1', id: 'e', question: '  ' })
    await panel.run(scope(), { type: 'sideQuestion', sessionId: 'c2', id: 'x', question: 'hi' })
    await panel.run(scope(), { type: 'sideQuestion', sessionId: 'c1', id: 'q', question: 'hi' })
    await panel.run(scope('d2'), { type: 'sideQuestionCancel', sessionId: 'c1', id: 'q' })
    await panel.run(scope(), { type: 'sideQuestionCancel', sessionId: 'c1', id: 'q' })

    expect(answers).toEqual([{ type: 'sideAnswer', sessionId: 'c1', id: 'e', outcome: 'empty' }])
    expect(calls.asked).toHaveLength(1)
    expect(calls.cancelled).toEqual([['c1', 'ask-1']])
  })
})

describe('быстрый режим, «Don’t continue» и откат с телефона', () => {
  it('быстрый режим и отказ от продолжения - только этому разговору', async () => {
    const { calls, scope, panel } = setup()

    await panel.run(scope(), { type: 'setFastMode', sessionId: 'c1', on: true })
    await panel.run(scope(), { type: 'cancelCarryOn', sessionId: 'c1' })

    expect(calls.options).toEqual([['c1', { fastMode: true }]])
    expect(calls.carryOn).toEqual(['c1'])
  })

  it('предпросмотр и откат: ответ нажавшему словами диалога ACC', async () => {
    const { calls, answers, scope, panel } = setup({
      rewound: true,
      prefill: 'hi',
      filesFailed: 'no copy',
    })

    await panel.run(scope(), { type: 'rewindPreview', sessionId: 'c1', uuid: 'not-a-uuid' })
    await panel.run(scope(), {
      type: 'rewind',
      sessionId: 'c1',
      uuid: UUID,
      conversation: false,
      files: false,
    })
    await panel.run(scope(), { type: 'rewindPreview', sessionId: 'c1', uuid: UUID })
    await panel.run(scope(), {
      type: 'rewind',
      sessionId: 'c1',
      uuid: UUID,
      conversation: true,
      files: true,
    })

    expect(calls.rewinds).toEqual([['c1', UUID, 'both']])
    expect(answers).toEqual([
      { type: 'rewindPreview', sessionId: 'c1', uuid: UUID, code: { state: 'none' } },
      {
        type: 'rewindOutcome',
        sessionId: 'c1',
        uuid: UUID,
        ok: true,
        conversation: true,
        prefill: 'hi',
        files: 'failed',
        detail: 'no copy',
      },
    ])
  })

  it('отказ и сбой - тоже ответ, иначе диалог на телефоне ждал бы вечно', async () => {
    const refused = setup({ rewound: false, reason: 'busy', detail: '' })
    const broken = setup(new Error('gone'))

    await refused.panel.run(refused.scope(), {
      type: 'rewind',
      sessionId: 'c1',
      uuid: UUID,
      conversation: true,
    })
    await broken.panel.run(broken.scope(), {
      type: 'rewind',
      sessionId: 'c1',
      uuid: UUID,
      files: true,
    })

    expect(refused.answers[0]).toMatchObject({ ok: false, reason: 'busy' })
    expect(broken.answers[0]).toMatchObject({ ok: false, reason: 'other' })
    expect(broken.calls.rewinds[0]?.[2]).toBe('code')
  })

  it('код под форком не вернулся - строка в ленте родителя', async () => {
    const { delivered, scope } = setup({ rewound: false, reason: 'code', detail: 'off' })

    await restoreCodeBehindFork(scope(), 'c1', UUID)

    expect(delivered.map((message) => JSON.parse(message) as Wire).at(-1)).toMatchObject({
      type: 'error',
      sessionId: 'c1',
      message: 'FORK_CODE|code|off',
    })
  })
})

const hit = (at: number): SearchHit => ({
  conversationId: 's1',
  uuid: `u${at}`,
  anchor: `u${at}`,
  speaker: 'you',
  at,
  title: 'T',
  titleSource: 'heuristic',
  messages: 3,
  snippet: 'x',
  spans: [[0, 1]],
  text: 'y'.repeat(2_000),
  truncated: false,
  length: 2_000,
})

describe('поиск по разговорам с телефона', () => {
  const searchSetup = (outcome: AiSearchOutcome) => {
    const found: FindRequest[] = []
    const cancelled: string[] = []
    const desk = {
      find: (_root: string, request: FindRequest) => {
        found.push(request)

        return Promise.resolve({
          scope: request.scope,
          hits: Array.from({ length: 40 }, (_, at) => hit(at)),
          terms: [{ term: 'x', paint: 1 }],
          counts: { chat: 40, project: 50, conversations: 2 },
          total: 40,
          failed: false,
        })
      },
      ask: (_root: string, runId: string, _query: string, onStep: (step: AiSearchStep) => void) => {
        onStep({ runId, kind: 'grep', subject: 'auth' })

        return Promise.resolve(outcome)
      },
      cancel: (runId: string) => cancelled.push(runId),
    } as unknown as SearchDesk

    return { ...setup(), desk, found, cancelled }
  }

  it('набранный: разговор вкладки по имени транскрипта, находки урезаны под кадр', async () => {
    const { desk, found, answers, scope } = searchSetup({ status: 'cancelled' })

    await runSearchCommand(scope(), desk, {
      type: 'search',
      id: 's',
      sessionId: 'c1',
      scope: 'chat',
      query: 'x',
    })

    const [answer] = answers as [{ hits: Record<string, unknown>[]; total: number }]

    expect(found[0]).toMatchObject({ sessionId: 's1', scope: 'chat', matchCase: false })
    expect(answer.hits).toHaveLength(PHONE_HITS)
    expect(answer.hits[0]).toMatchObject({ named: false, truncated: true, length: 2_000 })
    expect(String(answer.hits[0]?.['text'])).toHaveLength(PHONE_HIT_TEXT)
    expect(answer.total).toBe(40)
  })

  it('модели: шаги, потом находки; сбой - словами CLI; отмена - молча и только своё', async () => {
    const asked = searchSetup({ status: 'found', hits: [hit(1)] })
    const failed = searchSetup({
      status: 'failed',
      reason: 'failed',
      detail: '\n  Not logged in\nmore',
    })
    const quiet = searchSetup({ status: 'cancelled' })

    await runSearchCommand(asked.scope(), asked.desk, { type: 'searchAi', id: 'a', query: 'auth' })
    await runSearchCommand(failed.scope(), failed.desk, { type: 'searchAi', id: 'b', query: 'q' })
    await runSearchCommand(quiet.scope(), quiet.desk, { type: 'searchAi', id: 'c', query: 'q' })
    await runSearchCommand(quiet.scope(), quiet.desk, { type: 'searchCancel', id: 'c' })

    expect(asked.answers.map((answer) => answer['type'])).toEqual([
      'searchProgress',
      'searchResults',
    ])
    expect(asked.answers[0]).toEqual({
      type: 'searchProgress',
      id: 'a',
      kind: 'grep',
      subject: 'auth',
    })
    expect(asked.answers[1]).toMatchObject({ id: 'a', terms: [], total: 1 })
    expect(failed.answers.at(-1)).toMatchObject({ hits: [], error: 'Not logged in' })
    expect(quiet.answers.map((answer) => answer['type'])).toEqual(['searchProgress'])
    expect(quiet.cancelled).toEqual(['phone:d1:c'])
  })
})
