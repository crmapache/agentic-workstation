/**
 * Часы прогона сценария - одни у окна IDE и телефона. Поля пауз необязательны: IDE старше учёта
 * пауз телефону их не шлёт, и тогда время считается без вычетов.
 */

/** Прогон, как его видят часы: начало, конец (0 - идёт) и стоянки. */
export type RunTimes = {
  startedAt: number
  finishedAt: number
  /** Промежутки до подхвата («продолжить»). */
  idle?: number | undefined
  /** Паузы и вопросы человеку, уже закончившиеся, и сон компьютера. */
  rested?: number | undefined
  /** Идущая стоянка: с какого момента, 0 - нет. */
  restingSince?: number | undefined
}

/** Шаг прогона: начало (0 - не начат), конец (0 - идёт) и свои стоянки. */
export type StepTimes = {
  startedAt: number
  finishedAt: number
  rested?: number | undefined
}

/** Часы прогона: время работы, без промежутка до подхвата, пауз, вопросов человеку и сна. */
export const runWorked = (run: RunTimes, now: number): number => {
  const end = run.finishedAt > 0 ? run.finishedAt : now
  const resting = run.restingSince ?? 0
  const standing = run.finishedAt === 0 && resting > 0 ? Math.max(0, now - resting) : 0

  return Math.max(0, end - run.startedAt - (run.idle ?? 0) - (run.rested ?? 0) - standing)
}

/** Часы шага - так же, без своей стоянки и без идущей стоянки прогона; не начат - 0. */
export const stepWorked = (
  step: StepTimes,
  now: number,
  run?: Pick<RunTimes, 'restingSince' | 'finishedAt'>,
): number => {
  if (step.startedAt === 0) return 0

  const open = step.finishedAt === 0
  const end = open ? now : step.finishedAt
  const resting = run?.restingSince ?? 0
  const standing =
    open && run?.finishedAt === 0 && resting > 0
      ? Math.max(0, now - Math.max(resting, step.startedAt))
      : 0

  return Math.max(0, end - step.startedAt - (step.rested ?? 0) - standing)
}
