import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'

import { wirePathOf } from './kimi-follow'

/** Запись сообщения в разговор: только её строки разбираются, прочие пропускаются по началу. */
const MESSAGE = /^\{\s*"type"\s*:\s*"context\.append_message"/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Тексты сообщения ролью user и когда оно записано; не то - null. */
const userMessageOf = (line: string): { texts: string[]; at: number } | null => {
  try {
    const entry: unknown = JSON.parse(line)

    if (!isRecord(entry) || entry['agentId'] !== 'main' || typeof entry['time'] !== 'number') {
      return null
    }

    const message = isRecord(entry['message']) ? entry['message'] : {}
    const content = Array.isArray(message['content']) ? message['content'].filter(isRecord) : []

    if (message['role'] !== 'user') return null

    return {
      texts: content.flatMap((part) =>
        part['type'] === 'text' && typeof part['text'] === 'string' ? [part['text']] : [],
      ),
      at: entry['time'],
    }
  } catch {
    return null
  }
}

/**
 * Когда написано каждое сообщение разговора Kimi (ADR 0137): повтор истории по ACP идёт без
 * времени, и лента ставила всем сообщениям миг повтора. Время - из записи сообщения в журнале
 * сессии; тексты повтора те же, что в журнале, одинаковые берут время по порядку. Журнал
 * читается построчно: с картинками он бывает большим. Ответ - взять время по тексту куска.
 */
export const kimiHistoryTimes =
  (home: string) =>
  async (sessionId: string): Promise<(text: string) => number | null> => {
    const path = await wirePathOf(home, sessionId)
    const times = new Map<string, number[]>()

    try {
      const lines = path
        ? createInterface({ input: createReadStream(path), crlfDelay: Infinity })
        : []

      for await (const line of lines) {
        if (!MESSAGE.test(line)) continue

        const message = userMessageOf(line)

        for (const text of message?.texts ?? []) {
          times.set(text, [...(times.get(text) ?? []), message?.at ?? 0])
        }
      }
    } catch (error) {
      // Журнал не прочитался - у сообщений, до которых не дошли, время повтора, как раньше.
      console.warn('[kimi] время сообщений из журнала не прочиталось:', sessionId, error)
    }

    return (text) => times.get(text)?.shift() ?? null
  }
