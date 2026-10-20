import type { TFunction } from 'i18next'

import type { DraftChip, DraftToken } from '@shared/claude-draft'
import { CHIP_KINDS } from '@shared/claude-draft'
import type { RunMove, RunNote, RunStep, RunLimit, ScenarioRun } from '@shared/claude-scenario-runs'

import { formatCost, formatTokens, formatDuration } from './claude.utils'
import type { StageStanding } from './scenarios-timeline.utils'
import { cutCardOf } from './scenarios-timeline.utils'
import { LIMIT_WINDOW_KEYS } from './NoticeRow/NoticeRow.constants'

/**
 * Слова вкладки прогона (places.ts и moves.ts в ACC): где строка стоит в этапе, сколько этапа,
 * что панель сделала с аккаунтом, чем прогон кончился. Запись прогона несёт имена и цифры, а
 * фраза собирается здесь - в языке того, кто читает.
 */

/** Как этап ходит по кругу - то, что знает о нём строка шага таймлайна. */
export type StepPlace = { passes: number; untilDone: boolean; perItem: boolean }

/** Что знает о размере этапа его заголовок: items - длина списка, null - списка ещё нет. */
export type StageSize = { passes: number; untilDone: boolean; items?: number | null | undefined }

/** Метка на строке шага: проход, пункт списка или ничего у этапа, что идёт один раз. */
export const stepPlaceWords = (
  t: TFunction,
  step: Pick<RunStep, 'pass' | 'item'>,
  place: StepPlace,
): string => {
  if (place.perItem) {
    const item = step.item

    if (!item) return t('claudeCode.scenarios.run.step.listPending')
    if (item.count === 0) return t('claudeCode.scenarios.run.step.listEmpty')
    if (item.again) return t('claudeCode.scenarios.run.step.secondGo')

    return t('claudeCode.scenarios.run.step.itemOf', { index: item.index, count: item.count })
  }

  if (place.passes <= 1) return ''

  const values = { pass: step.pass, passes: place.passes }

  return place.untilDone
    ? t('claudeCode.scenarios.run.step.passOfUpTo', values)
    : t('claudeCode.scenarios.run.step.passOf', values)
}

/** Размер этапа в заголовке: длина списка или сколько раз он идёт по кругу. */
export const stageSizeWords = (t: TFunction, stage: StageSize): string => {
  if (stage.items !== undefined) {
    if (stage.items === null) return t('claudeCode.scenarios.run.stage.listAhead')

    return stage.items === 0
      ? t('claudeCode.scenarios.run.stage.listEmpty')
      : t('claudeCode.scenarios.run.stage.items', { count: stage.items })
  }

  if (stage.passes <= 1) return ''

  return stage.untilDone
    ? t('claudeCode.scenarios.run.stage.roundsUntil', { count: stage.passes })
    : t('claudeCode.scenarios.run.stage.rounds', { count: stage.passes })
}

/**
 * Заголовок этапа несёт свой вердикт: размер и где прогон относительно этапа - «done · 8m»,
 * «here now», «not reached». «Empty list» уже сказал, чем кончилось, и времени не занял.
 */
export const stageVerdictWords = (
  t: TFunction,
  stage: StageSize & { standing: StageStanding; took: number },
): string => {
  const standing =
    stage.items === 0
      ? ''
      : stage.standing === 'done'
        ? t('claudeCode.scenarios.run.stage.done', { took: formatDuration(stage.took) })
        : stage.standing === 'here'
          ? t('claudeCode.scenarios.run.stage.here')
          : t('claudeCode.scenarios.run.stage.notReached')

  return [stageSizeWords(t, stage), standing].filter(Boolean).join(' · ')
}

/** Пункт, ради которого строка, - именем от головы; пусто у строки не по пункту. */
export const itemLabelOf = (step: Pick<RunStep, 'item'>): string =>
  step.item && step.item.count > 0 ? step.item.label : ''

/** Час по часам читающего: с ним сравнивают свой вечер. */
export const clockOf = (at: number): string =>
  new Date(at).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })

/** Аккаунт, как его называет таймлайн: имя от человека или адрес; пусто - вход самого CLI. */
const accountName = (t: TFunction, name: string): string =>
  name || t('claudeCode.scenarios.run.limit.defaultAccount')

/** «The 5-hour limit» по имени окна CLI; незнакомое или пустое окно - «The usage limit». */
export const limitName = (t: TFunction, window: string): string => {
  const key = LIMIT_WINDOW_KEYS[window]

  return key
    ? t('claudeCode.scenarios.run.limit.named', { window: t(key) })
    : t('claudeCode.scenarios.run.limit.plain')
}

/** Фраза заметки панели (who: panel): переехала на другой аккаунт или ждёт лимита. */
export const moveWords = (t: TFunction, move: RunMove): string => {
  const to = accountName(t, move.to)

  if (move.reason === 'choice') return t('claudeCode.scenarios.run.moves.choice', { to })

  const from = accountName(t, move.from)
  const limit = limitName(t, move.window)
  const sentence =
    move.reason === 'unfit'
      ? move.waits
        ? t('claudeCode.scenarios.run.moves.unfitWait', { from })
        : t('claudeCode.scenarios.run.moves.unfitMoved', { from, to })
      : move.waits
        ? t('claudeCode.scenarios.run.moves.limitWait', { limit, from })
        : t('claudeCode.scenarios.run.moves.limitMoved', { limit, from, to })
  // Ожидание говорит, когда прогон пойдёт сам, - если это известно.
  const later =
    move.waits && move.until > 0
      ? t('claudeCode.scenarios.run.moves.goesOnAt', { clock: clockOf(move.until) })
      : ''

  return [sentence, later].filter(Boolean).join(' ')
}

/** Строка LIMIT, пока прогон пережидает лимит: чей, какое окно, когда пойдёт сам. */
export const limitWords = (t: TFunction, limit: RunLimit): string => {
  const account = accountName(t, limit.account)
  const clock = clockOf(limit.until)

  return limit.reason === 'unfit'
    ? t('claudeCode.scenarios.run.limit.unfitResting', { account, clock })
    : t('claudeCode.scenarios.run.limit.resting', {
        limit: limitName(t, limit.window),
        account,
        clock,
      })
}

/** Чем кончился законченный прогон - с карточкой, на которой встал: «stopped» без неё читалось «сломалось». */
export const endWords = (t: TFunction, run: ScenarioRun): string => {
  if (run.state === 'done') return t('claudeCode.scenarios.run.end.done')

  const card = cutCardOf(run)

  if (run.state === 'stopped') {
    return card
      ? t('claudeCode.scenarios.run.end.stopped', { card })
      : t('claudeCode.scenarios.run.end.stoppedEarly')
  }

  return card
    ? t('claudeCode.scenarios.run.end.failed', { card })
    : t('claudeCode.scenarios.run.end.failedEarly')
}

/**
 * Строки под итогом: поломка своим именем и ошибка движка - если слова поломки её уже не несут.
 * «Cut short by you» не пишется: итог над ней уже сказал, что остановил человек.
 */
export const endDetails = (t: TFunction, run: Pick<ScenarioRun, 'failure' | 'error'>): string[] => {
  const failure =
    run.failure && run.failure !== 'stopped'
      ? t(`claudeCode.scenarios.failures.${run.failure}`, { error: run.error })
      : ''
  const error = run.error && !failure.includes(run.error) ? run.error : ''

  return [failure, error].filter(Boolean)
}

/**
 * Показания шага в шапке его лога: время работы, токены, деньги - в порядке, в каком их ищут.
 * worked 0 - шаг ещё идёт: цифре, что бежит, не место в строке, которая стоит.
 */
export const stepFacts = (worked: number, tokens: number, cost: number): string =>
  [
    worked > 0 ? formatDuration(worked) : '',
    tokens > 0 ? formatTokens(tokens) : '',
    cost > 0 ? formatCost(cost) : '',
  ]
    .filter(Boolean)
    .join(' · ')

/**
 * Аргументы вызова, о котором спрашивают разрешения: целый JSON - с отступами, обрезанный
 * движком (уже не JSON) - как пришёл.
 */
export const detailText = (detail: string): string => {
  try {
    return JSON.stringify(JSON.parse(detail), null, 2)
  } catch {
    return detail
  }
}

/** Необязательные строки чипа: не строкой - кусок не той формы. */
const CHIP_TEXTS = ['range', 'path', 'text'] as const

const isToldChip = (value: unknown): value is DraftChip => {
  if (typeof value !== 'object' || value === null) return false

  const chip = value as Record<string, unknown>

  return (
    typeof chip['value'] === 'string' &&
    CHIP_KINDS.some((kind) => kind === chip['kind']) &&
    CHIP_TEXTS.every((field) => chip[field] === undefined || typeof chip[field] === 'string')
  )
}

const isToldToken = (value: unknown): value is DraftToken => {
  if (typeof value !== 'object' || value === null) return false

  const token = value as Record<string, unknown>

  return token['kind'] === 'text'
    ? typeof token['value'] === 'string'
    : token['kind'] === 'chip' && isToldChip(token['chip'])
}

/**
 * Чипы поля, с которыми ушли слова человека (без байтов картинок, только для показа); null -
 * запись их не несёт или они не той формы: тогда лента рисует текст заметки.
 */
export const toldTokens = (note: Pick<RunNote, 'tokens'>): DraftToken[] | null =>
  Array.isArray(note.tokens) && note.tokens.length > 0 && note.tokens.every(isToldToken)
    ? note.tokens
    : null

/** Штамп последних слов человека: под ними встаёт «главный поток пишет ответ». */
export const lastToldAt = (notes: readonly RunNote[]): number =>
  notes.reduce((last, note) => (note.who === 'person' ? Math.max(last, note.at) : last), 0)
