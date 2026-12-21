import type { TFunction } from 'i18next'

import type { CalendarSourceFormWire } from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

/**
 * Строка источника под именем: вид и как он читается - синк идёт, не прочитался (почему), скрыт,
 * не в накладках, сколько встреч. Порядок - от того, что требует внимания, к справке.
 */
export const sourceLineOf = (t: TFunction, source: CalendarSourceFormWire): string => {
  const state =
    source.phase !== 'idle'
      ? t(`calendarSources.phases.${source.phase}`, { defaultValue: source.phase })
      : source.failure
        ? t(`calendarSources.failures.${source.failure}`, { defaultValue: source.failure })
        : t('calendarSources.count', { count: source.count })

  return [
    t(`calendarSources.kinds.${source.kind}`, { defaultValue: source.kind }),
    state,
    ...(source.visible ? [] : [t('calendarSources.hidden')]),
    ...(source.inOverlaps ? [] : [t('calendarSources.notInOverlaps')]),
  ].join(' · ')
}
