import type { ImageMediaType, PendingRequest, ImageAttachment } from '@shared/claude'
import { EFFORT_LEVELS, IMAGE_MEDIA_TYPES } from '@shared/claude'
import { MODEL_NAME_PATTERN } from '@shared/claude-prefs'

import { soften } from '../agent/commands'
import type { ClaudeService } from '../../claude/claude-service'
import type { Outgoing } from '../../claude/conversation/outbox'
import type { ShellBridge } from './shell-bridge'
import { promptReceived } from './shell-messages'

/** Где выполняется команда телефона: разговоры, мост, кто спросил и куда ему ответить. */
export type CommandScope = {
  claude: ClaudeService
  bridge: ShellBridge
  projectPath: string
  deviceId: string
  /** Ответ спросившему - и через минуты после просьбы (/btw, поиск модели): линия сольёт сама. */
  answer: (message: string) => void
}

/** Разговор, названный телефоном, - только из проекта, про который просьба. */
export const ownConversation = (scope: CommandScope, wire: unknown): string | null => {
  const conversationId = scope.bridge.conversationOf(typeof wire === 'string' ? wire : '')
  const meta = conversationId
    ? scope.claude.getState().conversations.find((item) => item.id === conversationId)
    : undefined

  return meta?.projectPath === scope.projectPath ? meta.id : null
}

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Фото с телефона - байтами: пути на телефоне агенту не прочесть. */
const imagesOf = (value: unknown): ImageAttachment[] =>
  Array.isArray(value)
    ? value.flatMap((image: unknown) => {
        const { mediaType, data } = (image ?? {}) as { mediaType?: unknown; data?: unknown }
        const known = IMAGE_MEDIA_TYPES.includes(mediaType as ImageMediaType)

        return known && typeof data === 'string'
          ? [{ mediaType: mediaType as ImageMediaType, data }]
          : []
      })
    : []

/**
 * Сообщения телефона, уже взятые, - по id на разговор (последние 64). Повтор после
 * обрыва - обычное дело, и сказать его дважды значило бы дважды начать ход.
 */
export class ArrivedMessages {
  private readonly seen = new Map<string, string[]>()

  first(conversationId: string, id: string): boolean {
    const ids = this.seen.get(conversationId) ?? []

    if (ids.includes(id)) return false

    this.seen.set(conversationId, [...ids.slice(-63), id])

    return true
  }

  undo(conversationId: string, id: string): void {
    this.seen.set(
      conversationId,
      (this.seen.get(conversationId) ?? []).filter((known) => known !== id),
    )
  }
}

/** Вопрос разговора по id телефона: разрешение - по id запроса, план и выбор - по id вызова. */
const heldBy = (scope: CommandScope, match: (pending: PendingRequest) => boolean) => {
  for (const meta of scope.claude.getState().conversations) {
    if (meta.projectPath !== scope.projectPath) continue

    const held = scope.claude.runtime(meta.id).held.find((entry) => match(entry.pending))

    if (held) return { conversationId: meta.id, pending: held.pending }
  }

  return null
}

/** Сообщение или очередь с телефона: взять один раз и сказать телефону, что дошло. */
export const takePrompt = async (
  scope: CommandScope,
  arrived: ArrivedMessages,
  payload: Payload,
) => {
  const wire = text(payload['sessionId'])
  const conversationId = scope.bridge.conversationOf(wire)
  const id = text(payload['id'])

  if (!conversationId) return

  if (!id || arrived.first(conversationId, id)) {
    const message: Outgoing = {
      text: text(payload['text']),
      images: imagesOf(payload['images']),
      draft: null,
      remote: true,
    }
    const quotes = Array.isArray(payload['quotes'])
      ? payload['quotes'].filter((quote) => typeof quote === 'string')
      : []

    scope.bridge.notePhonePrompt(conversationId, {
      text: message.text,
      tokens: payload['tokens'],
      quotes,
      id,
    })

    try {
      if (payload['type'] === 'queuePrompt') {
        await scope.claude.actions.enqueue(conversationId, message, text(payload['before']) || null)
      } else {
        await scope.claude.actions.send(conversationId, message)
      }
    } catch (error) {
      if (id) arrived.undo(conversationId, id)

      throw error
    }
  }

  if (id) scope.answer(promptReceived(wire, id))
}

/** Ответ на разрешение, план или вопрос с вариантами - через ту же дверь, что у окна. */
export const answerQuestion = (scope: CommandScope, payload: Payload): void => {
  const type = text(payload['type'])
  const id = text(payload['id'])

  if (type === 'permissionDecision') {
    const found = heldBy(
      scope,
      (pending) => pending.kind === 'permission' && pending.requestId === id,
    )
    const decision = soften(type, text(payload['decision']))

    if (!found) return

    scope.claude.actions.respond(found.conversationId, id, {
      kind: 'permission',
      decision: decision === 'deny' ? { behavior: 'deny', message: '' } : { behavior: 'allow' },
    })

    return
  }

  const found = heldBy(
    scope,
    (pending) => pending.kind !== 'permission' && pending.toolUseId === id,
  )

  if (!found) {
    // Спросивший процесс умер: ответ уходит обычным сообщением, как у окна.
    const fallback = text(payload['text'])
    const conversationId = scope.bridge.conversationOf(text(payload['sessionId']))

    if (type === 'askAnswer' && fallback && conversationId) {
      void scope.claude.actions.send(conversationId, { text: fallback, images: [], draft: null })
    }

    return
  }

  const { conversationId, pending } = found

  if (type === 'planDecision' && pending.kind === 'plan') {
    const approved = text(payload['decision']) === 'approve'

    scope.claude.actions.respond(conversationId, pending.requestId, {
      kind: 'plan',
      approved,
      acceptEdits: false,
      feedback: text(payload['message']),
    })
  }

  if (type === 'askAnswer' && pending.kind === 'question') {
    const answers = Object.fromEntries(
      Object.entries((payload['answers'] ?? {}) as Payload).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    )

    scope.claude.actions.respond(conversationId, pending.requestId, { kind: 'question', answers })
  }

  if (type === 'askDismiss' && pending.kind === 'question') {
    scope.claude.actions.respond(conversationId, pending.requestId, {
      kind: 'permission',
      decision: { behavior: 'deny', message: '' },
    })
  }
}

/** Остановка, очередь, модель и усилие разговора, имя вкладки. */
export const steerConversation = (scope: CommandScope, payload: Payload): void => {
  const conversationId = scope.bridge.conversationOf(text(payload['sessionId']))

  if (!conversationId) return

  const { actions } = scope.claude
  const runtime = scope.claude.runtime(conversationId)

  switch (payload['type']) {
    case 'stop':
      actions.interrupt(conversationId)
      break
    case 'kill':
      actions.forceStop(conversationId)
      break
    case 'stopTask':
      actions.stopTask(conversationId, text(payload['taskId']))
      break
    case 'unqueuePrompt':
      actions.removeQueued(conversationId, text(payload['id']))
      break
    case 'reorderQueue': {
      const ids = Array.isArray(payload['ids'])
        ? payload['ids'].filter((id) => typeof id === 'string')
        : []

      ids.forEach((id, index) => runtime.outbox.move(id, index))
      break
    }
    case 'setModel': {
      const model = text(payload['model'])

      if (MODEL_NAME_PATTERN.test(model) && !model.startsWith('-'))
        actions.setOptions(conversationId, { model })
      break
    }
    case 'setEffort': {
      const effort = EFFORT_LEVELS.find((level) => level === payload['effort'])

      if (effort) actions.setOptions(conversationId, { effort })
      break
    }
    case 'renameSession': {
      const title = text(payload['title']).trim()

      // Первое сообщение именует вкладку само (догадкой): имя «от человека» с телефона его бы заперло.
      if (title && runtime.meta.titleSource !== 'default') {
        void scope.claude.tabs.rename(conversationId, title)
      }
      break
    }
  }
}
