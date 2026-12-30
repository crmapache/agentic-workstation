import { createContext } from 'react'

/** Карточки доски проекта разговора по номеру (id карточки) и как открыть её экран. */
export type CardLinks = {
  cards: ReadonlyMap<number, string>
  onOpen: (cardId: string) => void
}

/**
 * Куда ведут номера карточек (ADR 0313) - ставит экран разговора. null - номера остаются текстом:
 * журнал шага, комментарии карточки, уведомление.
 */
export const CardLinksContext = createContext<CardLinks | null>(null)

/**
 * Номера сообщения, которые не карточки (пул-реквесты, недопечатанный), - строкой через пробел: пока
 * ответ печатается, она почти всегда та же. null - здесь номера не ссылки (подпись другой ссылки).
 */
export const ForeignNumbersContext = createContext<string | null>(null)
