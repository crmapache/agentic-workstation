import { mergeLines } from './send-news'
import { normalizeMessage } from './send-text'

/**
 * Черновики сообщений разговора (ADR 0255) - общее у Browser и Computer Use. Черновик помнит
 * переписку, какой она была до набора, и принадлежит сообщению: находится по набранному тексту, а
 * не по приложению или вкладке. Раньше он был один на приложение: модель искала чат в строке
 * поиска Telegram, черновик открывался там, и весь открытый потом чат сходил за новые сообщения.
 */

export type Draft = {
  /** Где набран: приложение (Computer Use) или адрес вкладки (Browser). */
  place: string
  /** Что набиралось: сообщение бывает набрано частями, заново или исправлено. */
  typed: string[]
  /** Переписка, какой её прочли: до набора и в отказах send после него. */
  lines: readonly string[]
}

/** Больше черновиков разговору не нужно: самые старые - брошенные и набор в строках поиска. */
const DRAFTS_MAX = 20

/** Сколько знаков текста набрано этим куском: один входит в другой - длина меньшего, иначе 0. */
const overlap = (typed: string, text: string): number => {
  const part = normalizeMessage(typed).trim()
  const whole = normalizeMessage(text).trim()

  return whole.includes(part) || part.includes(whole) ? Math.min(part.length, whole.length) : 0
}

export class DraftBook {
  private drafts: Draft[] = []

  /**
   * Черновик, которому принадлежит текст: набранное в нём покрывает текст больше, чем в других, -
   * так имя, набранное в строке поиска, не сходит за сообщение, где это имя есть. Поровну -
   * последний. place - только там; не дан - где угодно. Нет такого - null.
   */
  find(text: string, place?: string): Draft | null {
    let best: Draft | null = null
    let most = 0

    for (const draft of this.drafts) {
      if (place !== undefined && draft.place !== place) continue

      const score = Math.max(...draft.typed.map((typed) => overlap(typed, text)))

      if (score > 0 && score >= most) {
        best = draft
        most = score
      }
    }

    return best
  }

  /** Последний черновик места: к нему дописывают. */
  last(place: string): Draft | null {
    return this.drafts.findLast((draft) => draft.place === place) ?? null
  }

  open(draft: Draft): Draft {
    this.drafts = [...this.drafts, draft].slice(-DRAFTS_MAX)

    return draft
  }

  /** Модель увидела переписку такой (строки - в отказе send): дальше новое - только после неё. */
  markRead(draft: Draft, lines: readonly string[]): void {
    draft.lines = mergeLines(draft.lines, lines)
  }

  /** Сообщение ушло. */
  close(draft: Draft): void {
    this.drafts = this.drafts.filter((one) => one !== draft)
  }
}
