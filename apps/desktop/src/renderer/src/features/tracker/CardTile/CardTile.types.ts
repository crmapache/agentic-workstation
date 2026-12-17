import type { TrackerCard, TrackerCardRef } from '@shared/tracker'

export type CardTileProps = { card: TrackerCard; groupId: string }

/**
 * Начало описания для плитки: текст без адресов и хост первого адреса для метки ссылки. more -
 * сколько ещё разных адресов в описании, кроме первого.
 */
export type CardPreview = { text: string; host: string | null; more: number }

export type CardMetaProps = { card: TrackerCard; today: number; preview: CardPreview }

export type CardScenarioProps = { card: TrackerCard }

/** Полоса ожидания сверху ждущей карточки (ADR 0230). */
export type WaitsStripProps = { card: TrackerCard }

/** Галочка ждущей карточки - замок: отметить её нельзя. */
export type WaitLockProps = { card: TrackerCard }

/** Номер связанной карточки кнопкой: наведение показывает её на доске, нажатие открывает. */
export type CardRefButtonProps = { target: TrackerCardRef }

/** Что меню «⋯» знает о карточке: её саму. */
export type CardMenuArgs = Pick<CardTileProps, 'card'>
