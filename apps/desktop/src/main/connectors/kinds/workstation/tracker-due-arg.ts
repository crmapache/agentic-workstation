import type { TrackerDue } from '@shared/tracker'

import { ArgumentError } from '../native-tools'

const DUE = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/

/**
 * Срок одной строкой - так же, как его показывает tracker_board: модель пишет то, что прочла.
 * null или '' - снять срок.
 */
export const dueArg = (value: unknown): TrackerDue | null => {
  if (value === null || value === '') return null

  const match = typeof value === 'string' ? DUE.exec(value.trim()) : null

  if (!match?.[1])
    throw new ArgumentError(
      '"due" is YYYY-MM-DD or YYYY-MM-DD HH:MM (local time of this computer), empty to clear',
    )

  return {
    date: match[1],
    time: match[2] && match[3] ? `${match[2].padStart(2, '0')}:${match[3]}` : null,
  }
}
