/**
 * Как ряд кнопок поля уступает место на узкой панели (как в ACC): вместо переноса на
 * новую строку ряд отдаёт по шагу - имя на чипе редактора (или выключенный чип целиком),
 * «/», лупу, звёздочку, - и только потом Send и Queue сужаются до первой буквы (это уже
 * раскладка, стили). Арифметика здесь, замер - в composer-fit.hooks.ts.
 */

/** Что ряд может отдать: имя чипа редактора, выключенный чип целиком, квадратные кнопки. */
export type FitStep = 'editorName' | 'editorChip' | 'slash' | 'search' | 'improve'

/** Как стоит чип редактора: с именем, одним перечёркнутым значком или его нет. */
export type EditorFit = 'named' | 'muted' | null

/**
 * Квадраты, которые уходят, первым - самый дешёвый: «/» печатается и с клавиатуры, у
 * поиска есть ⌘F. Скрепка и сценарии не уходят никогда.
 */
const SQUARES: readonly FitStep[] = ['slash', 'search', 'improve']

/**
 * Шаги по порядку. Первым - имя на чипе редактора: значок остаётся кнопкой, имя - в его
 * подсказке; выключенный чип не несёт ничего и уходит целиком - настройка и есть дорога
 * назад.
 */
export const fitSteps = (editor: EditorFit, present: ReadonlySet<FitStep>): FitStep[] => {
  const head: FitStep[] =
    editor === 'named' ? ['editorName'] : editor === 'muted' ? ['editorChip'] : []

  return [...head, ...SQUARES.filter((step) => present.has(step))]
}

/** Замер дробный, а раскладка округляет свои коробки: столько - «ровно». */
const TOLERANCE = 0.5

/**
 * Сколько шагов отдать после замера - по одному за раз: после шага ряд меряется заново,
 * и следующий отдаётся, только если и этого не хватило. short - насколько ряду не хватает
 * места при Send и Queue во всю ширину (меньше нуля - запас), back - сколько места займёт
 * последний отданный шаг, если его вернуть. Вернуть - только с пикселем запаса: иначе
 * вернувшийся шаг стал бы поводом снова уйти на следующем замере, и ряд мигал бы.
 */
export const nextFit = (level: number, steps: number, short: number, back: number): number => {
  const current = Math.min(level, steps)

  if (short > TOLERANCE && current < steps) return current + 1
  if (current > 0 && short + back < -1) return current - 1

  return current
}

/**
 * Подпись кнопки, разрезанная на первую букву и остальное: кнопка сужается до буквы и не
 * дальше, а раскладка держит этот пол, только если буква - своя коробка. По кодовым
 * точкам: буква вне базовой плоскости не режется пополам.
 */
export const firstLetter = (text: string): [string, string] => {
  const [head = '', ...rest] = Array.from(text)

  return [head, rest.join('')]
}
