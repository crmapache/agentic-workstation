import type { TrackerCard, TrackerCardRef } from '@shared/tracker'
import type { TrackerSubtask } from '@shared/tracker-subtasks'

/** inDay - карточка стоит в дне недельного листа: день говорит шапка, на плитке его нет. */
export type CardTileProps = { card: TrackerCard; groupId: string; inDay: boolean }

/**
 * Начало описания для плитки: текст без адресов и хост первого адреса для метки ссылки. more -
 * сколько ещё разных адресов в описании, кроме первого.
 */
export type CardPreview = { text: string; host: string | null; more: number }

export type CardMetaProps = {
  card: TrackerCard
  today: number
  preview: CardPreview
  inDay: boolean
  /** День карточки уже стоит на строке её следующей подзадачи: второй раз меткой его нет. */
  isDayShown: boolean
}

/**
 * Полоса подзадач (ADR 0296): next - следующая (null - всё отмечено), day - день недели, в котором
 * стоит карточка; null - она не в дне.
 */
export type NextSubtaskProps = {
  card: TrackerCard
  next: TrackerSubtask | null
  day: string | null
  today: number
}

export type CardScenarioProps = { card: TrackerCard }

/** Полоса ожидания сверху ждущей карточки (ADR 0230). */
export type WaitsStripProps = { card: TrackerCard }

/** Обстоятельства под строкой «Waits for» (ADR 0297): на доске их только читают. */
export type WaitsObstaclesProps = { obstacles: TrackerCard['obstacles'] }

/** Галочка ждущей карточки - замок: отметить её нельзя. */
export type WaitLockProps = { card: TrackerCard }

/** Номер связанной карточки кнопкой: наведение показывает её на доске, нажатие открывает. */
export type CardRefButtonProps = { target: TrackerCardRef }

/** Что меню «⋯» знает о карточке: её саму и где она стоит. */
export type CardMenuArgs = Pick<CardTileProps, 'card' | 'groupId'>
