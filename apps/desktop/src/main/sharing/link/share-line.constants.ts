import { FRAME_SEALED } from '@agentic-workstation/remote-protocol/frame'

import { buildFrame } from '../../remote/wire/frame'
import type { ShareGreeting } from './share-messages'
import { encodeGreeting } from './share-messages'

/** Молчит дольше трёх стуков (PING_MS) - линии нет, хотя релей и на связи. */
export const SILENCE_MS = 45_000

/**
 * Столько хозяин ждёт пропавшего гостя: закрытая на минуту крышка ноутбука ход не рвёт, а
 * процессы ушедшего насовсем не висят.
 */
export const GONE_MS = 5 * 60_000

/** Первый повтор приветствия и потолок паузы между ними. */
export const HELLO_MS = 4_000

export const HELLO_MAX_MS = 60_000

/** Открытый кадр рукопожатия: номер 0, запечатанные начинаются с 1. */
export const plainFrame = (to: Buffer, from: Buffer, message: ShareGreeting): Buffer =>
  buildFrame(FRAME_SEALED, to, from, 0n, encodeGreeting(message))
