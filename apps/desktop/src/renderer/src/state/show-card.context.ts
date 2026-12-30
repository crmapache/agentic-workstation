import { useContext, createContext } from 'react'

import type { NumberedCard } from '@shared/tracker-card-numbers'

/** Показать карточку на доске активного проекта: листает к ней и обводит, окна карточки не открывает. */
export type ShowCard = (card: NumberedCard) => void

/**
 * Номер карточки в чате ведёт на доску (ADR 0313). Лента и трекер - разные фичи и друг друга не видят:
 * действие кладёт сюда workbench, как открытие файла (open-file.context.ts).
 */
export const ShowCardContext = createContext<ShowCard | null>(null)

/** Действие «показать карточку»; null - окно без раскладки (витрина, тест). */
export const useShowCard = () => useContext(ShowCardContext)
