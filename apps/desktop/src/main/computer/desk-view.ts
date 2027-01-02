import type { CapsulePermit, CapsuleActivity } from '@shared/computer'

import type { DeskStep, DeskView } from './computer-desk.types'

/** Чем занят стол - из этого складывается капсула. */
export type DeskMoment = Pick<DeskView, 'ask' | 'secret'> & {
  permit: CapsulePermit | null
  isPaused: boolean
  /** Мышь взял человек посреди работы (ADR 0322). */
  isPersonActing: boolean
  isWorking: boolean
  /** Шаг, который идёт. */
  step: DeskStep | null
  /** Последняя законченная фраза модели после шага. */
  said: string | null
}

const activityOf = ({ isWorking, step, said }: DeskMoment): CapsuleActivity | null => {
  if (isWorking) return step

  return said ? { kind: 'said', text: said } : null
}

/**
 * Занятый экран глазами капсулы. Просит экран (ADR 0322) - только просьба: ничего ещё не делается.
 * Действует - шаг, думает - его последняя фраза после шага (нет - только состояние), на паузе и пока
 * мышь у человека - только состояние.
 */
export const deskViewOf = (moment: DeskMoment): DeskView => {
  const { permit, ask, secret, isPaused, isPersonActing, isWorking } = moment

  if (permit) return { state: 'ready', activity: null, ask: null, permit }

  const isStill = isPaused || isPersonActing

  return {
    state: isPaused ? 'paused' : isPersonActing ? 'held' : isWorking ? 'working' : 'ready',
    activity: isStill ? null : activityOf(moment),
    ask,
    ...(secret ? { secret } : {}),
  }
}
