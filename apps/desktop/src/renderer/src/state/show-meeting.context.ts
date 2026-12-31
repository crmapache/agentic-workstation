import { useContext, createContext } from 'react'

import type { MeetingSpot } from '@shared/meeting-link'

/** Показать встречу в календаре: листает к её дню и открывает карточку. */
export type ShowMeeting = (meeting: MeetingSpot) => void

/**
 * Адрес встречи в чате ведёт в календарь (ADR 0317). Лента и календарь - разные фичи и друг друга не
 * видят: действие кладёт сюда workbench, как показ карточки на доске (show-card.context.ts).
 */
export const ShowMeetingContext = createContext<ShowMeeting | null>(null)

/** Действие «показать встречу»; null - окно без раскладки (витрина, тест). */
export const useShowMeeting = () => useContext(ShowMeetingContext)
