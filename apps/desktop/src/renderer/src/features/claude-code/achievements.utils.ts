import type { AchievementState } from '@shared/claude-stats'
import { ACHIEVEMENT_GROUPS } from '@shared/claude-stats'

import { TIER_PAINTS, ACHIEVEMENT_UNITS } from './achievements.constants'
import { duration, compactNumber, durationTight, groupThousands } from './stats-format.utils'
import type {
  EarnedTier,
  DressedGroup,
  AchievementUnit,
  AchievementFilter,
  AchievementSummary,
  DressedAchievement,
} from './stats.types'

/**
 * Какой из пяти красок носит ступень при такой длине лестницы. Короткая лестница
 * растягивается на тот же диапазон: последняя планка лестницы из двух - её верх, и стоять на
 * нём должно выглядеть так же «сделано», как на любом верху. По ней - пипсы, краска карточки
 * и её место в разбросе тиров: иначе три места спорили бы об одной карточке.
 */
export const paintOf = (tier: number, steps: number): number => {
  if (tier <= 0) return 0
  if (steps >= TIER_PAINTS) return Math.min(TIER_PAINTS, tier)

  return Math.max(1, Math.min(TIER_PAINTS, Math.round((tier / steps) * TIER_PAINTS)))
}

/**
 * Сколько пройдено между взятой планкой и следующей. От взятой, а не от нуля: на середине
 * лестницы полоса от нуля почти полна на любом тире и ничего не говорит о подъёме. Если
 * следующая планка - следующее число (лестница по одному), между ними нечего заполнять -
 * тогда доля от целого.
 */
export const progressOf = (value: number, target: number | null, line: number | null): number => {
  if (target === null || target <= 0) return 1

  const from = line !== null && line > 0 && line < target ? line : 0
  const climb = target - from

  return Math.max(0, Math.min(1, climb <= 1 ? value / target : (value - from) / climb))
}

export const dress = (state: AchievementState): DressedAchievement => {
  const steps = Math.max(1, state.steps)
  const tier = Math.max(0, Math.min(steps, Math.round(state.tier)))

  return {
    id: state.id,
    unit: ACHIEVEMENT_UNITS[state.id],
    tier,
    steps,
    earned: tier > 0,
    progress: progressOf(state.value, state.target, state.line),
    value: state.value,
    target: state.target,
    line: state.line,
    earnedAt: state.earned,
  }
}

/** Все ачивки по группам в порядке экрана; неизвестные id (новее окна) отбрасываются. */
export const dressAll = (states: readonly AchievementState[]): DressedGroup[] => {
  const byId = new Map(states.map((state) => [state.id, state]))

  return ACHIEVEMENT_GROUPS.map((group) => ({
    id: group.id,
    items: group.items.map((id) =>
      dress(
        byId.get(id) ?? { id, tier: 0, steps: 1, value: 0, target: null, line: null, earned: {} },
      ),
    ),
  }))
}

/**
 * Группы с тем, что пропускает фильтр, без опустевших. «В процессе» - сдвинутое и не
 * законченное: цифра на нуле не начата, и список неначатого - это «всё» без взятого.
 */
export const filterGroups = (groups: readonly DressedGroup[], filter: AchievementFilter) =>
  groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        filter === 'all'
          ? true
          : filter === 'earned'
            ? item.earned
            : item.value > 0 && item.tier < item.steps,
      ),
    }))
    .filter((group) => group.items.length > 0)

export const summarize = (groups: readonly DressedGroup[]): AchievementSummary => {
  const items = groups.flatMap((group) => group.items)
  const spread = Array.from({ length: TIER_PAINTS + 1 }, () => 0)

  for (const item of items) {
    const column = paintOf(item.tier, item.steps)

    spread[column] = (spread[column] ?? 0) + 1
  }

  return {
    earned: items.filter((item) => item.earned).length,
    completed: items.filter((item) => item.tier >= item.steps).length,
    total: items.length,
    tiers: items.reduce((total, item) => total + item.tier, 0),
    tiersTotal: items.reduce((total, item) => total + item.steps, 0),
    spread,
  }
}

/**
 * Последние взятые тиры, новые первыми, - по одному на ачивку, её последний: два тира за
 * неделю - одно событие, а не две карточки в ряду из четырёх.
 */
export const recentlyEarned = (groups: readonly DressedGroup[], limit: number): EarnedTier[] =>
  groups
    .flatMap((group) => group.items)
    .flatMap((item) => {
      const tiers = Object.entries(item.earnedAt)
        .map(([tier, at]) => ({ tier: Number(tier), at }))
        .filter(({ tier }) => Number.isInteger(tier) && tier >= 1 && tier <= item.steps)
        .sort((left, right) => right.at - left.at || right.tier - left.tier)
      const [latest] = tiers

      return latest ? [{ item, ...latest }] : []
    })
    .sort((left, right) => right.at - left.at || right.tier - left.tier)
    .slice(0, limit)

/**
 * Ближе всех к следующей планке - то, к чему стоит тянуться. По пройденной доле, а не по
 * остатку: десять строк до ста тысяч - не близко, а два дня до тридцати - близко.
 */
export const closest = (groups: readonly DressedGroup[]): DressedAchievement | null => {
  let best: DressedAchievement | null = null

  for (const item of groups.flatMap((group) => group.items)) {
    if (item.target === null || item.value <= 0) continue
    if (best === null || item.progress > best.progress) best = item
  }

  return best
}

/** Цифра ачивки в её единице: «7h 23m», «18.4k», «1 284». */
export const figureOf = (unit: AchievementUnit, value: number): string => {
  if (unit === 'minutes') return duration(value)
  if (unit === 'lines') return compactNumber(value)

  return groupThousands(value)
}

/** Цифра против цели: «23/30», «2.9h/4h», «18k/100k». */
export const againstTarget = (unit: AchievementUnit, value: number, target: number): string =>
  unit === 'minutes'
    ? `${durationTight(value)}/${durationTight(target)}`
    : `${figureOf(unit, value)}/${figureOf(unit, target)}`

/** Сколько осталось до следующей планки - в единице ачивки: «7», «18m», «2h». */
export const remainingOf = (item: DressedAchievement): string => {
  const left = Math.max(0, (item.target ?? 0) - item.value)

  if (item.unit !== 'minutes') return groupThousands(left)

  const hours = Math.floor(left / 60)
  const rest = Math.round(left % 60)

  if (hours === 0) return `${rest}m`

  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
}
