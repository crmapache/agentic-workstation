import type { ParseKeys } from 'i18next'

import type { ImproveNote } from './improve.types'

/**
 * Сколько отвергнутых вариантов едет со следующим нажатием: чем старше вариант, тем
 * меньше он говорит о том, чего хотят сейчас.
 */
export const IMPROVE_ATTEMPTS_KEPT = 4

/** Почему переписывание не вышло - словами над полем. */
export const IMPROVE_NOTE_KEYS: Record<ImproveNote, ParseKeys> = {
  'cli-not-found': 'claudeCode.improve.notes.cliNotFound',
  outdated: 'claudeCode.improve.notes.outdated',
  timeout: 'claudeCode.improve.notes.timeout',
  empty: 'claudeCode.improve.notes.empty',
  failed: 'claudeCode.improve.notes.failed',
  changed: 'claudeCode.improve.notes.changed',
}
