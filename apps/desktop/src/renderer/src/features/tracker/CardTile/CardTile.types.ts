import type { TrackerCard } from '@shared/tracker'

export type CardTileProps = {
  card: TrackerCard
  groupId: string
  /** Продолжение задачи (стоит в цепочке справа), а не задача группы. */
  followUp: boolean
  /** Задача цепочки: к ней добавляются продолжения. */
  rootId: string
}

/**
 * Начало описания для плитки: текст без адресов и хост первого адреса для метки ссылки. more -
 * сколько ещё разных адресов в описании, кроме первого.
 */
export type CardPreview = { text: string; host: string | null; more: number }

export type CardMetaProps = { card: TrackerCard; today: number; preview: CardPreview }

export type CardScenarioProps = { card: TrackerCard }

/** Что меню «⋯» знает о карточке: её саму, группу, ось сдвига и задачу цепочки. */
export type CardMenuArgs = Pick<CardTileProps, 'card' | 'groupId' | 'followUp' | 'rootId'>
