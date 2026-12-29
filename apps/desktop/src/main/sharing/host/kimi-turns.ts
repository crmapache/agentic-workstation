import { isRecord } from '@shared/records'

import { kimiTurnFailure } from '../../kimi/kimi-turn-failure'
import type { TurnWatch } from './host-process'

/**
 * Отказ сервера посреди хода (кончился лимит подписки) Kimi по ACP не говорит: ход кончается как
 * обычно, а причина - только в его журнале. Журнал у хозяина, поэтому и читает его хозяин, а гостю ход
 * приходит уже отказом.
 */
export const kimiTurns = (home: string): TurnWatch => {
  const failureOf = kimiTurnFailure(home)
  const turns = new Map<unknown, { sessionId: string; at: number }>()

  return {
    started: ({ id, method, params }) => {
      const sessionId = isRecord(params) ? params['sessionId'] : null

      if (method === 'session/prompt' && typeof sessionId === 'string') {
        turns.set(id, { sessionId, at: Date.now() })
      }
    },
    ended: (message) => {
      const turn = message['method'] === undefined ? turns.get(message['id']) : undefined

      if (!turn) return null

      turns.delete(message['id'])

      if (!isRecord(message['result']) || message['result']['stopReason'] !== 'end_turn')
        return null

      return failureOf(turn.sessionId, turn.at).then(
        (text) =>
          text === null
            ? message
            : { jsonrpc: '2.0', id: message['id'], error: { code: -32_603, message: text } },
        () => message,
      )
    },
  }
}
