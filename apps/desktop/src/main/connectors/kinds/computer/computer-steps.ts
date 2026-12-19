import { numberArg, stringArg, ToolOutput, ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { isMultiline } from '../../../browser/typed-lines'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { SHOT_CAPTION } from '../../../computer/computer-camera'
import { ComputerError } from '../../../computer/computer-error'
import type { Glance } from '../../../computer/computer-seen'
import { windowsChangedAt } from '../../../computer/computer-seen'
import type { Point } from '../../../computer/computer.types'
import { COMPUTER_ACTIONS, type ComputerActionName } from './computer-actions'
import { stepOf, deskKey, chordArg, deskCall, pointArg, typeArgs, expectArg } from './computer-args'

/**
 * Несколько действий Computer Use одним вызовом (ADR 0138, 0216): модель планирует по одному
 * снимку цепочку - кликнуть в поле, набрать, нажать Return - и IDE делает её с теми же проверками,
 * что у отдельных инструментов, а модель получает один снимок в конце. Кругов к модели и снимков
 * в разговоре в разы меньше. Этим же движком идёт кусок показа Walkthrough (свой вид шага -
 * подсветка).
 */

/** Шагов в одном вызове: несколько, которые видны на одном снимке, а не вся работа. */
export const STEPS_MAX = 8

/** Ожидание внутри цепочки: дать странице или анимации кончиться, не больше. */
const WAIT_STEP_MAX_S = 10

const ACTIONS = Object.keys(COMPUTER_ACTIONS) as ComputerActionName[]

export type Step = Record<string, unknown> & { do: string }

/** Что вышло из шага: строка для модели, снимок после действия, остановка цепочки. */
export type StepResult = { line: string; answer?: ComputerAnswer; stop?: boolean }

/** Свой вид шага сверх действий Computer Use и ожидания (подсветка показа Walkthrough). */
export type ExtraStep = {
  kind: string
  /** Точки шага в пикселях снимка: по ним сверяется, что окна там те же, что на снимке. */
  points: (step: Step) => Point[]
  /** Разбор аргументов до первого действия; кривой - ArgumentError. */
  check: (step: Step) => void
  run: (step: Step, call: NativeCall) => Promise<StepResult>
}

const kindsOf = (extra: readonly ExtraStep[]): string[] => [
  ...extra.map((one) => one.kind),
  'wait',
  ...ACTIONS,
]

/**
 * Точки шага, по которым видно, что он целит туда, куда модель смотрела. У клавиатуры точек нет:
 * клик перед набором законно выводит окно вперёд.
 */
const pointsOf = (step: Step, extra: readonly ExtraStep[]): Point[] => {
  const own = extra.find((one) => one.kind === step.do)

  if (own) return own.points(step)
  if (step.do === 'drag') return [pointArg(step), pointArg(step, 'to_x', 'to_y')]
  if (step.do === 'click' || step.do === 'move' || step.do === 'scroll') return [pointArg(step)]

  return []
}

/**
 * Аргументы шага - до первого действия: кривой пятый шаг не должен всплыть, когда четыре уже
 * сделаны, - модель не узнала бы, что из цепочки случилось.
 */
const checkStep = (step: Step, extra: readonly ExtraStep[]): void => {
  pointsOf(step, extra)
  extra.find((one) => one.kind === step.do)?.check(step)

  if (step.do === 'type') typeArgs(step)
  if (step.do === 'click') {
    expectArg(step)
    chordArg(stringArg(step, 'modifiers'))
  }
  if (step.do === 'key' && !chordArg(stringArg(step, 'keys', true))) {
    throw new ArgumentError('"keys" is empty.')
  }
}

/**
 * Return сразу за многострочным текстом отправил бы его непроверенным (ADR 0095): как у type с
 * submit - только после однострочного. Многострочное сообщение модель сверяет по снимку сама.
 */
const checkSend = (step: Step, next: Step | undefined): void => {
  const keys = next?.do === 'key' ? stringArg(next, 'keys') : undefined
  const text = step.do === 'type' ? stringArg(step, 'text') : undefined

  if (keys && text && /\b(return|enter)\b/i.test(keys) && isMultiline(text)) {
    throw new ArgumentError(
      'Return right after multi-line text would send it unchecked: end the steps after type, check the field on the screenshot, then press Return.',
    )
  }
}

/**
 * Шаги из аргументов: от 1 до STEPS_MAX, известного вида, каждый разобран до первого действия.
 * Слова модели о всей цепочке (intent) достаются шагам без своих - капсуле есть что показать.
 */
export const stepsArg = (args: Record<string, unknown>, extra: readonly ExtraStep[] = []) => {
  const intent = args['intent']
  const steps = Array.isArray(args['steps'])
    ? args['steps'].map((step: unknown) =>
        typeof intent === 'string' && typeof step === 'object' && step && !('intent' in step)
          ? { ...step, intent }
          : step,
      )
    : args['steps']
  const kinds = kindsOf(extra)

  if (!Array.isArray(steps) || steps.length === 0 || steps.length > STEPS_MAX) {
    throw new ArgumentError(`"steps" is a list of 1 to ${STEPS_MAX} steps.`)
  }

  const isStep = (value: unknown): value is Step =>
    typeof value === 'object' &&
    value !== null &&
    kinds.includes(String((value as Record<string, unknown>)['do']))

  if (!steps.every(isStep)) {
    throw new ArgumentError(`Every step needs "do": one of ${kinds.join(', ')}.`)
  }

  for (const [index, step] of steps.entries()) {
    try {
      checkStep(step, extra)
      checkSend(step, steps[index + 1])
    } catch (error) {
      if (error instanceof ArgumentError) {
        throw new ArgumentError(`Step ${index + 1}: ${error.message}`)
      }

      throw error
    }
  }

  return steps
}

/**
 * Сбой руки посреди цепочки (нет разрешения, приложение не ответило) - остановка с его словами, а
 * не исключение: модель должна знать, какие шаги до него уже сделаны.
 */
const runSafely = async (run: () => Promise<StepResult>): Promise<StepResult> => {
  try {
    return await run()
  } catch (error) {
    if (error instanceof ComputerError) return { line: error.message, stop: true }

    throw error
  }
}

/**
 * Окна в точках шага - те же, что на снимке, по которому модель назвала всю цепочку (start): меню
 * или окно, которое открыл прошлый шаг, модель не видела, и точки в нём - наугад. Своя сверка
 * действия смотрит на снимок после прошлого шага и этого не заметит.
 */
const movedSince = (
  agent: ComputerAgent,
  key: string,
  start: Glance,
  pixels: readonly Point[],
): string | null => {
  const aimed = agent.aim(key, pixels)

  if ('refusal' in aimed) return aimed.refusal

  return windowsChangedAt(start, agent.glance(), pixels.map(aimed.toScreen))
}

/** Ответ действия на две части: что сделано и подпись снимка. Подписи нет - всё «сделано». */
const partsOf = (text: string): { said: string; caption: string } => {
  const at = text.indexOf(SHOT_CAPTION)

  return at < 0
    ? { said: text, caption: '' }
    : { said: text.slice(0, at).trim(), caption: text.slice(at) }
}

const runStep = async (
  step: Step,
  agent: ComputerAgent,
  call: NativeCall,
  previous: ComputerAnswer | null,
  extra: readonly ExtraStep[],
): Promise<StepResult> => {
  const own = extra.find((one) => one.kind === step.do)

  if (own) return own.run(step, call)

  if (step.do === 'wait') {
    // Ожидание по экрану (ADR 0216): поменялось и успокоилось - дальше сразу, не дожидаясь срока.
    const seconds = numberArg(step, 'seconds', { min: 0, max: WAIT_STEP_MAX_S, fallback: 1 })
    const answer = await agent.screenshot(
      deskCall(call, stepOf(step, 'screenshot')),
      null,
      seconds * 1000,
    )

    return { line: partsOf(answer.text).said || `Waited ${seconds} s.`, answer }
  }

  const answer = await COMPUTER_ACTIONS[step.do as ComputerActionName](step, agent, call)
  const said = partsOf(answer.text).said

  if (answer.isRefusal) return { line: said, answer, stop: true }

  // Снимок до байта тот же - шаг ничего не поменял: дальше шли бы по экрану, которого нет.
  const isStill = previous !== null && step.do !== 'move'

  return isStill && previous.picture.data === answer.picture.data
    ? { line: `${said} It changed nothing on the screen.`, answer, stop: true }
    : { line: said, answer }
}

/**
 * Цепочка шагов по одному снимку модели: по очереди, первый отказ, шаг без перемены на экране или
 * окно, открывшееся там, куда целит следующий шаг, её останавливают. Ответ - что сделано по шагам
 * и один снимок в конце.
 */
export const runSteps = async (
  steps: readonly Step[],
  agent: ComputerAgent,
  call: NativeCall,
  extra: readonly ExtraStep[] = [],
): Promise<ToolOutput> => {
  const key = deskKey(call)
  const start = agent.glance()
  const lines: string[] = []
  let last: ComputerAnswer | null = null
  let isStopped = false
  let hasShot = false

  for (const [index, step] of steps.entries()) {
    const points = pointsOf(step, extra)
    const moved = index > 0 && points.length > 0 ? movedSince(agent, key, start, points) : null
    const result: StepResult = moved
      ? { line: moved, stop: true }
      : await runSafely(() => runStep(step, agent, call, last, extra))

    lines.push(`${index + 1}. ${step.do}: ${result.line}`)
    last = result.answer ?? last
    // Снимок после этого шага - правда об экране, только если шаг его и сделал.
    hasShot = result.answer !== undefined
    isStopped = result.stop === true

    if (isStopped) {
      const left = steps.length - index - 1

      if (left === 1) lines.push(`Step ${steps.length} was not done.`)
      if (left > 1) lines.push(`Steps ${index + 2}-${steps.length} were not done.`)

      break
    }
  }

  // Последний шаг не снимал экран (подсветка, остановка до действия) - снять сейчас.
  const final =
    hasShot && last
      ? last
      : await agent.screenshot(deskCall(call, stepOf({}, 'screenshot')), null, 0)
  const { caption } = partsOf(final.text)

  return new ToolOutput({
    content: [
      { type: 'image', data: final.picture.data, mimeType: final.picture.mimeType },
      { type: 'text', text: [...lines, caption].join('\n') },
    ],
    ...(isStopped ? { isError: true } : {}),
  })
}

const NUMBER = { type: 'number' } as const

/** Поля шага Computer Use: у каждого вида - свои, остальные он не читает. */
export const STEP_PROPERTIES = {
  x: {
    ...NUMBER,
    description: 'click, move, scroll, drag: X in pixels of your latest screenshot.',
  },
  y: NUMBER,
  to_x: { ...NUMBER, description: 'drag: where to let go.' },
  to_y: NUMBER,
  expect: { type: 'string', description: 'click: the whole label, like the click tool.' },
  button: { type: 'string', enum: ['left', 'right', 'middle'] },
  clicks: NUMBER,
  modifiers: { type: 'string' },
  text: { type: 'string', description: 'type: one line; use key for Return.' },
  submit: { type: 'boolean' },
  keys: { type: 'string', description: 'key: like "cmd+t".' },
  repeat: NUMBER,
  direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
  amount: NUMBER,
  seconds: {
    ...NUMBER,
    description: `wait: up to ${WAIT_STEP_MAX_S}, ends as soon as the screen changes and settles.`,
  },
  intent: { type: 'string', description: 'Why this step, a few words for the user.' },
} as const

/**
 * Схема инструмента с цепочкой: steps - список шагов с полем do и полями своего вида; top - поля
 * самого вызова.
 */
export const stepsSchema = (
  kinds: readonly string[],
  properties: Record<string, object>,
  top: Record<string, object> = {},
) => ({
  type: 'object' as const,
  properties: {
    ...top,
    steps: {
      type: 'array',
      maxItems: STEPS_MAX,
      items: {
        type: 'object',
        properties: { do: { type: 'string', enum: kinds }, ...properties },
        required: ['do'],
      },
    },
  },
  required: ['steps'],
})

/** Виды шагов цепочки Computer Use без своих: ожидание и действия. */
export const COMPUTER_STEP_KINDS = kindsOf([])
