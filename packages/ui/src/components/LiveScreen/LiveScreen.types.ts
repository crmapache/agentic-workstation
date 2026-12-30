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
 * inline - окошко в чате: не выше доли окна; stage - крупно в своём окне: сколько даёт место;
 * thumb - обложка записи.
 */
export type LiveScreenSize = 'inline' | 'stage' | 'thumb'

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
