import type { AchievementId, AchievementState } from '@shared/claude-stats'
import { ACHIEVEMENT_GROUPS } from '@shared/claude-stats'

import type { AchievementMetrics } from './achievement-metrics'

/**
 * Лестница ачивки: планки в единице её цифры. Веха - лестница из одной планки: «первый
 * форк» не бывает пятыми долями, и окно рисует её одной полосой без римской цифры. Слова и
 * иконки живут в окне, по тем же id.
 */
export type AchievementRule = {
  /** Планки по возрастанию. */
  ladder: readonly number[]
  metric: keyof AchievementMetrics
}

const ladder = (metric: keyof AchievementMetrics, ...steps: number[]): AchievementRule => ({
  ladder: steps,
  metric,
})

/** Веха: одна планка. */
const milestone = (metric: keyof AchievementMetrics, line: number) => ladder(metric, line)

/**
 * Планки калиброваны под агента, а не под человека с клавиатурой: пятый тир - примерно год
 * плотной работы, первый - первые дни. «Нормальный» темп агента - тысячи строк и сотни
 * команд в день; на «человеческих» планках экран заполнился бы за два дня. Лестницы
 * привычки (серии, выходные, недели) медленные сами по себе. Двигаешь планку - подними
 * RULES_VERSION и впиши id в RECALIBRATIONS.
 */
export const ACHIEVEMENT_RULES: Record<AchievementId, AchievementRule> = {
  'steady-hand': ladder('bestStreak', 3, 7, 14, 30, 60),
  'month-straight': milestone('bestStreak', 30),
  quarter: ladder('activeDays', 7, 21, 45, 70, 90),
  'weekend-crew': ladder('weekendDays', 1, 5, 10, 25, 50),
  'early-riser': ladder('earlyPrompts', 10, 50, 150, 500, 1200),
  'night-shift': ladder('latePrompts', 10, 50, 150, 500, 1200),
  'full-week': ladder('fullWeeks', 1, 2, 4, 8, 16),
  'second-wind': ladder('returns', 1, 2, 3, 5, 10),
  'two-hundred': ladder('sessions', 5, 25, 50, 100, 200),
  'a-year-in': ladder('daysSinceFirst', 7, 30, 90, 180, 365),
  // Единственная, что берётся отсутствием: праздники без панели.
  'home-for-the-holidays': ladder('holidayDaysOff', 1, 2, 5, 9, 18),
  // Время в панели: каждая планка вдесятеро выше прежней - от часа до десяти тысяч.
  'hours-in-panel': ladder('minutes', 60, 600, 6_000, 60_000, 600_000),
  'deep-work': ladder('longestStretch', 15, 30, 60, 120, 240),
  marathon: ladder('longestSession', 30, 60, 120, 240, 480),
  'full-day': ladder('longestDay', 60, 120, 240, 480, 720),
  sprint: ladder('maxTurnsInHour', 5, 10, 20, 35, 60),
  'quick-turn': ladder('quickTurns', 25, 150, 600, 1500, 3000),
  'long-haul': ladder('longTurns', 5, 50, 250, 800, 2000),
  'first-diff': milestone('edits', 1),
  // Строки агента: одна лестница, а не цепочка карточек про одну и ту же цифру.
  'lines-written': ladder('linesAdded', 50_000, 350_000, 2_500_000, 15_000_000, 100_000_000),
  'big-diff': ladder('biggestEdit', 150, 400, 900, 1600, 2500),
  surgeon: ladder('singleLineEdits', 10, 50, 150, 400, 1000),
  refactor: ladder('maxFilesInTurn', 3, 8, 16, 30, 50),
  housekeeper: ladder('linesRemoved', 500, 2500, 10_000, 40_000, 100_000),
  'test-first': ladder('testTurns', 10, 50, 150, 400, 1000),
  rollback: ladder('editsRefused', 1, 10, 40, 100, 250),
  reader: ladder('reads', 100, 1000, 5000, 15_000, 40_000),
  'grep-hound': ladder('searches', 50, 500, 2500, 8000, 25_000),
  shell: ladder('commands', 100, 1000, 6000, 25_000, 100_000),
  writer: ladder('writes', 10, 100, 500, 2000, 7500),
  'todo-keeper': ladder('todosDone', 5, 25, 75, 200, 500),
  planner: ladder('plansApproved', 1, 10, 30, 80, 200),
  mcp: ladder('mcpConnected', 1, 3, 6, 10, 15),
  'plugin-shelf': ladder('plugins', 1, 3, 6, 12, 20),
  slash: ladder('slashCommands', 1, 3, 7, 12, 20),
  attachment: ladder('attachments', 10, 100, 400, 1200, 4000),
  forked: milestone('forks', 1),
  'fork-master': ladder('maxForksInTree', 2, 5, 10, 25, 50),
  'deep-tree': ladder('maxDepth', 1, 2, 3, 4, 5),
  quoted: ladder('quotes', 10, 50, 150, 400, 1000),
  historian: ladder('historian', 1, 5, 15, 40, 100),
  remote: milestone('devicesPaired', 1),
  'on-the-road': ladder('phonePrompts', 5, 50, 150, 400, 1000),
  watched: ladder('watched', 1, 5, 15, 40, 100),
  ceiling: ladder('ranOutFiveHour', 1, 5, 20, 60, 150),
  // По планке на бесплатный способ сказать спасибо: звезда на GitHub и рассказать другу
  // (отзыва на странице маркетплейса, как у плагина ACC, у IDE нет). Чаевые - не планка:
  // лестница, которую можно пройти деньгами, - просьба о деньгах.
  thanks: ladder('thanks', 1, 2),
}

/** Все id по порядку экрана. */
export const ACHIEVEMENT_IDS: readonly AchievementId[] = ACHIEVEMENT_GROUPS.flatMap(
  (group) => group.items,
)

/**
 * По какой версии планок записаны моменты тиров в книге. Поднимается, когда планка
 * сдвинулась: тогда книга разово забывает тиры сдвинутых ачивок и зарабатывает их заново -
 * пятый тир против планки, которой больше нет, ничего о работе не говорит.
 */
export const RULES_VERSION = 1

/**
 * Что забывает каждая версия правил: версия → id сдвинутых ачивок. По версиям, а не одной
 * кучей: книга забывает только то, что сдвинулось после версии, по которой её мерили, -
 * отнять заработанное заново второй раз было бы враньём в другую сторону.
 */
export const RECALIBRATIONS: Readonly<Record<number, readonly AchievementId[]>> = {}

/** Ачивки, чьи планки сдвинулись с версии version. */
export const forgottenSince = (
  version: number,
  current = RULES_VERSION,
  recalibrations = RECALIBRATIONS,
): Set<string> => {
  if (version >= current) return new Set()

  return new Set(
    Object.entries(recalibrations)
      .filter(([moved]) => Number(moved) > version && Number(moved) <= current)
      .flatMap(([, ids]) => ids),
  )
}

/** Сколько планок пройдено: 0..длина лестницы. */
export const tierOf = (rule: AchievementRule, value: number): number =>
  rule.ladder.filter((line) => value >= line).length

/** Следующая планка над взятым тиром; null - брать нечего. */
export const targetOf = (rule: AchievementRule, tier: number): number | null =>
  rule.ladder[tier] ?? null

/**
 * Планка, за которую стоит взятый тир; null - ничего не взято. Окну нужна и она: полоска
 * прогресса заполняется от взятой планки, а «недавно заработанное» подписано тем, за что
 * тир дан, а не цифрой сейчас.
 */
export const lineOf = (rule: AchievementRule, tier: number): number | null =>
  tier > 0 ? (rule.ladder[tier - 1] ?? null) : null

/**
 * Где стоит каждая ачивка. Взятые тиры - пол: цифру могут пересчитать честнее (и она
 * станет меньше), но взятое и отпразднованное назад не гаснет.
 */
export const evaluateAchievements = (
  metrics: AchievementMetrics,
  floors: ReadonlyMap<string, number> = new Map(),
): Omit<AchievementState, 'earned'>[] =>
  ACHIEVEMENT_IDS.map((id) => {
    const rule = ACHIEVEMENT_RULES[id]
    const value = metrics[rule.metric]
    const steps = rule.ladder.length
    const floor = Math.min(floors.get(id) ?? 0, steps)
    const tier = Math.max(tierOf(rule, value), floor)

    return {
      id,
      tier,
      steps,
      value,
      target: targetOf(rule, tier),
      line: lineOf(rule, tier),
    }
  })
