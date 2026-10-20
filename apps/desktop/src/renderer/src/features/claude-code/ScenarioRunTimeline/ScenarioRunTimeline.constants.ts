import type { StepState } from '@shared/claude-scenario-runs'

/** Шаг, у которого ход открыт: работает, спросил, голова судит его ответ. */
export const GOING_STATES: readonly StepState[] = ['running', 'asking', 'judging']

/**
 * Запас обмера обрезки: высота текста и окна подгоняется под сетку экрана, и ровно влезший
 * текст бывает на долю точки выше окна - он не обрезан.
 */
export const CUT_SLACK_PX = 1
