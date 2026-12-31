import type { AgentPointerTone } from '../AgentPointer/AgentPointer.types'

/** Стрелка ИИ на картинке: доля её ширины и высоты и номер нажатия. */
export type LiveScreenPointer = { x: number; y: number; presses: number }

/** Кадр: JPEG и стрелка. jpeg null - картинка та же, сдвинулась только стрелка. */
export type LiveScreenPicture = { jpeg: Uint8Array | null; pointer: LiveScreenPointer | null }

/** Откуда кадры: подписка, которая сразу отдаёт последний. */
export type LiveScreenFeed = {
  subscribe: (listener: (picture: LiveScreenPicture) => void) => () => void
}

/**
 * inline - окошко в чате: не выше доли окна; stage - крупно на телефоне: не выше потолка; fill - всё
 * место родителя-колонки (Modal full): во всю ширину, а не хватает высоты - ниже и уже; thumb -
 * обложка записи.
 */
export type LiveScreenSize = 'inline' | 'stage' | 'fill' | 'thumb'

export type LiveScreenProps = {
  feed: LiveScreenFeed
  /** Что на картинке - скринридеру. */
  label: string
  size?: LiveScreenSize | undefined
  /** Картинка стоит: ИИ отошёл или на паузе. Тише живой. */
  dimmed?: boolean | undefined
  /** Чья стрелка рисуется поверх кадра. */
  tone?: AgentPointerTone | undefined
}
