import type { RemoteLinkState } from '@shared/remote'

import type { BadgeTone } from '@amazing-ide/ui/Badge.types'

/**
 * Цвет состояния связи - смыслом (ADR 0006): выключено - нейтрально, дозвон -
 * «внимание», на линии - «в порядке», релей лежит или отказал - ошибка.
 */
export const STATE_TONES: Record<RemoteLinkState, BadgeTone> = {
  idle: 'neutral',
  connecting: 'warning',
  connected: 'success',
  reconnecting: 'warning',
  relayDown: 'danger',
  refused: 'danger',
}

/** Отсчёт под кодом пары - раз в секунду, пока код на экране. */
export const COUNTDOWN_MS = 1000

/** «Слышали 5 min ago» у устройств - раз в минуту: точнее никому не нужно. */
export const SEEN_TICK_MS = 60_000

/** Клетка QR в пикселях и тихая зона в клетках: сканируется с монитора на вытянутой руке. */
export const QR_CELL = 4

export const QR_MARGIN = 4
