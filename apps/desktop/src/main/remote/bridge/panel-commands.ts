import type { RewindScope, RewindOutcome, RewindPreview } from '@shared/claude-rewind'

import { ASIDE_TEXT_LIMIT } from '../../claude/panel/panel.constants'
import {
  forkCodeError,
  phoneSideHistory,
  sideAnswerMessage,
  sideProgressMessage,
  rewindOutcomeMessage,
  rewindPreviewMessage,
} from './panel-messages'
import type { CommandScope } from './phone-commands'
import { ownConversation } from './phone-commands'

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** id вопроса телефона - короткая строка: он только возвращается ему же в ответе. */
const MAX_ID_CHARS = 100

/** Имя сообщения в разговоре: откат и форк называют его uuid (Rewind.isUuid в ACC). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isMessageUuid = (value: string): boolean => UUID.test(value)

/** Что откатить, словами диалога телефона: оба флага, только разговор или только код. */
const scopeOf = (conversation: boolean, files: boolean): RewindScope | null =>
  conversation && files ? 'both' : conversation ? 'conversation' : files ? 'code' : null

/**
 * Служебное поверх разговора с телефона (SessionCommands в ACC): вопрос сбоку и его отмена,
 * быстрый режим, «Don't continue» под ожиданием лимита, откат. Ответы - тому, кто спросил:
 * цепочка /btw и диалог отката живут на его экране. Вопросы сбоку помнятся по устройству и
 * id телефона - отменить можно только свой.
 */
export class PanelCommands {
  private readonly asides = new Map<string, { conversationId: string; askId: string }>()

  async run(scope: CommandScope, payload: Payload): Promise<void> {
    const conversationId = ownConversation(scope, payload['sessionId'])

    if (!conversationId) return

    const { claude } = scope

    switch (payload['type']) {
      case 'sideQuestion':
        return this.ask(scope, conversationId, payload)
      case 'sideQuestionCancel':
        return this.cancel(scope, payload)
      case 'setFastMode':
        // Только этот разговор: быстрый режим настроек машины не пишет, как и в ACC.
        claude.actions.setOptions(conversationId, { fastMode: payload['on'] === true })

        return
      case 'cancelCarryOn':
        return claude.panel.carryOn.cancel(conversationId)
      case 'rewindPreview':
        return this.preview(scope, conversationId, text(payload['uuid']))
      case 'rewind':
        return this.rewind(scope, conversationId, payload)
    }
  }

  /** Устройство отпущено: его вопросы сбоку больше некому ждать. */
  forget(deviceId: string): void {
    for (const key of this.asides.keys())
      if (key.startsWith(`${deviceId}\0`)) this.asides.delete(key)
  }

  private ask(scope: CommandScope, conversationId: string, payload: Payload) {
    const id = text(payload['id']).slice(0, MAX_ID_CHARS)
    const wire = scope.bridge.wireOf(conversationId)
    const question = text(payload['question']).trim().slice(0, ASIDE_TEXT_LIMIT)
    const key = `${scope.deviceId}\0${id}`

    // Без id ответу некуда встать; повтор после обрыва - тот же вопрос, он уже в пути.
    if (!id || this.asides.has(key)) return

    // Пустой - всё равно ответ: карточка на телефоне уже стоит «думает».
    if (!question) return scope.answer(sideAnswerMessage(wire, id, { state: 'empty', text: '' }))

    const askId = scope.claude.panel.aside.askFor(
      conversationId,
      question,
      phoneSideHistory(payload['history']),
      {
        progress: (line) => scope.answer(sideProgressMessage(wire, id, line)),
        end: (ending) => {
          this.asides.delete(key)
          scope.answer(sideAnswerMessage(wire, id, ending))
        },
      },
    )

    this.asides.set(key, { conversationId, askId })
  }

  private cancel(scope: CommandScope, payload: Payload) {
    const asked = this.asides.get(`${scope.deviceId}\0${text(payload['id'])}`)

    if (asked) scope.claude.panel.aside.cancel(asked.conversationId, asked.askId)
  }

  private async preview(scope: CommandScope, conversationId: string, uuid: string) {
    if (!isMessageUuid(uuid)) return

    const code = await scope.claude.actions
      .previewRewind(conversationId, uuid)
      .catch((error: unknown): RewindPreview => {
        console.warn('[remote] предпросмотр отката не вышел:', error)

        return { state: 'unavailable', detail: '' }
      })

    scope.answer(rewindPreviewMessage(scope.bridge.wireOf(conversationId), uuid, code))
  }

  /** Откат - та же дверь, что у окна: обрезку разговора мост скажет всем сам (onRewound). */
  private async rewind(scope: CommandScope, conversationId: string, payload: Payload) {
    const uuid = text(payload['uuid'])
    const chosen = scopeOf(payload['conversation'] === true, payload['files'] === true)

    if (!isMessageUuid(uuid) || !chosen) return

    // Без ответа диалог на телефоне стоял бы «working» вечно - сбой тоже ответ.
    const outcome = await scope.claude.actions
      .rewind(conversationId, uuid, chosen)
      .then((done) => done.outcome)
      .catch((error: unknown): RewindOutcome => {
        console.warn('[remote] откат с телефона не прошёл:', error)

        return { rewound: false, reason: 'other', detail: '' }
      })

    scope.answer(rewindOutcomeMessage(scope.bridge.wireOf(conversationId), uuid, chosen, outcome))
  }
}

/**
 * Форк «в новой вкладке» с кодом (диалог отката телефона): код родителя возвращается к виду
 * до сообщения уже после того, как форк открыт, - диалога больше нет, и отказ говорится в
 * ленту родителя (behindFork в ACC).
 */
export const restoreCodeBehindFork = async (
  scope: CommandScope,
  parentId: string,
  before: string,
): Promise<void> => {
  if (!isMessageUuid(before)) return

  const { outcome } = await scope.claude.actions.rewind(parentId, before, 'code')

  if (!outcome.rewound) scope.bridge.sayError(parentId, forkCodeError(outcome))
}
