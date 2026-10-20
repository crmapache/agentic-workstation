import type { TFunction } from 'i18next'

import { figureOf, remainingOf, againstTarget } from './achievements.utils'
import type { DressedAchievement } from './stats.types'

/**
 * Цифра карточки: против цели («23/30», «2.9h/4h»), а на верху лестницы - своё слово
 * ачивки («4 weeks», «3 at once», у вехи - «done»).
 */
export const valueText = (item: DressedAchievement, t: TFunction): string =>
  item.target !== null
    ? againstTarget(item.unit, item.value, item.target)
    : t(`claudeCode.stats.achievements.items.${item.id}.done`, {
        value: figureOf(item.unit, item.value),
        count: item.value,
      })

/**
 * За что взят тир - словами ачивки и по планке, а не по цифре сейчас: третий тир, взятый
 * на шести часах, под «7h 23m» ничего не объясняет. «Thanks» - по числу способов.
 */
export const noteText = (item: DressedAchievement, t: TFunction): string => {
  const value = item.line ?? item.value

  if (item.id === 'thanks' && value >= 2) {
    return t('claudeCode.stats.achievements.items.thanks.noteWays.2')
  }

  return t(`claudeCode.stats.achievements.items.${item.id}.note`, {
    value: figureOf(item.unit, value),
    count: value,
  })
}

/** «23 of 30 days · 7 to go» - где цифра стоит против следующей планки. */
export const standingText = (item: DressedAchievement, t: TFunction): string => {
  const options = {
    value: figureOf(item.unit, item.value),
    target: figureOf(item.unit, item.target ?? 0),
    left: remainingOf(item),
  }

  if (item.unit === 'days') return t('claudeCode.stats.achievements.standingDays', options)
  if (item.unit === 'lines') return t('claudeCode.stats.achievements.standingLines', options)

  return t('claudeCode.stats.achievements.standing', options)
}
