import type { JoinedState, SharedKeyState } from '@shared/sharing'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Срок и потолок «без предела» - значение списка: пустая строка читалась бы как «не выбрано». */
export const NO_LIMIT = 'none'

export const EXPIRY_DAYS = [7, 30, 90] as const

/** Токенов в сутки: от пары вопросов до полного рабочего дня агента. */
export const DAILY_TOKENS = [200_000, 1_000_000, 5_000_000, 20_000_000] as const

/** Промежутки расхода на карточке ключа, от короткого к длинному. */
export const SPENDING_SPANS = ['today', 'month', 'total'] as const

export const SHARED_TONES: Record<SharedKeyState, BadgeTone> = {
  waiting: 'neutral',
  offline: 'neutral',
  online: 'success',
  paused: 'warning',
  spent: 'warning',
  expired: 'danger',
}

export const JOINED_TONES: Record<JoinedState, BadgeTone> = {
  calling: 'neutral',
  away: 'neutral',
  online: 'success',
  paused: 'warning',
  spent: 'warning',
  revoked: 'danger',
  expired: 'danger',
  taken: 'danger',
  version: 'warning',
}

/** Отказы, после которых IDE сама больше не звонит: попробовать ещё раз решает человек. */
export const REFUSED_STATES: readonly JoinedState[] = ['revoked', 'expired', 'taken', 'version']
