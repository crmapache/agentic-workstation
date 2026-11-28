import type { MarkPoint } from '@shared/walkthrough'

import { numberArg, stringArg, booleanArg, ToolOutput, ArgumentError } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import { COMPUTER_ACTIONS, type ComputerActionName } from '../computer/computer-actions'
import {
  stepOf,
  chordArg,
  deskCall,
  pointArg,
  typeArgs,
  expectArg,
} from '../computer/computer-args'
import type { ComputerAnswer } from '../../../computer/computer-agent'
import { SHOT_CAPTION } from '../../../computer/computer-agent'
import { ComputerError } from '../../../computer/computer-error'
import { LIVE_MOTION } from '../../../computer/computer-hand'
import type { Glance } from '../../../computer/computer-seen'
import { windowsChangedAt } from '../../../computer/computer-seen'
import type { WalkthroughApi } from './walkthrough-tools'

/** Шагов в одном куске показа: несколько, которые видны на одном снимке, а не весь показ. */
const STEPS_MAX = 8

/** Пауза внутри куска: дать анимации кончиться, не больше. */
const WAIT_STEP_MAX_S = 10

const ACTIONS = Object.keys(COMPUTER_ACTIONS) as ComputerActionName[]

const KINDS = ['highlight', 'wait', ...ACTIONS] as const

type Step = Record<string, unknown> & { do: (typeof KINDS)[number] }

const isStep = (value: unknown): value is Step =>
  typeof value === 'object' &&
  value !== null &&
  (KINDS as readonly string[]).includes(String((value as Record<string, unknown>)['do']))

const stepsArg = (args: Record<string, unknown>): Step[] => {
  const steps = args['steps']

  if (!Array.isArray(steps) || steps.length === 0 || steps.length > STEPS_MAX) {
    throw new ArgumentError(`"steps" is a list of 1 to ${STEPS_MAX} steps.`)
  }

  if (!steps.every(isStep)) {
    throw new ArgumentError(`Every step needs "do": one of ${KINDS.join(', ')}.`)
  }

  for (const [index, step] of steps.entries()) {
    try {
      checkStep(step)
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
 * Точки шага, по которым видно, что он целит туда, куда модель смотрела: у мыши - её точки, у
 * подсветки - углы. У клавиатуры точек нет: клик перед набором законно выводит окно вперёд.
 */
const pointsOf = (step: Step): MarkPoint[] => {
  if (step.do === 'highlight') return [pointArg(step, 'x0', 'y0'), pointArg(step, 'x1', 'y1')]
  if (step.do === 'drag') return [pointArg(step), pointArg(step, 'to_x', 'to_y')]
  if (step.do === 'click' || step.do === 'move' || step.do === 'scroll') return [pointArg(step)]

  return []
}

/** Что вышло из шага: строка для модели, снимок после действия, остановка куска. */
type StepResult = { line: string; answer?: ComputerAnswer; stop?: boolean }

/**
 * Аргументы шага - до первого действия: кривой пятый шаг не должен всплыть, когда четыре уже
 * сделаны, - модель не узнала бы, что из куска случилось.
 */
const checkStep = (step: Step): void => {
  pointsOf(step)

  if (step.do === 'highlight') stringArg(step, 'say', true)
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
 * Сбой руки посреди куска (нет разрешения, приложение не ответило) - остановка с его словами, а не
 * исключение: модель должна знать, какие шаги до него уже сделаны.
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
 * Окна в точках шага - те же, что на снимке, по которому модель назвала весь кусок (start): меню
 * или окно, которое открыл прошлый шаг, модель не видела, и точки в нём - наугад. Своя сверка
 * действия смотрит на снимок после прошлого шага и этого не заметит.
 */
const movedSince = (
  api: WalkthroughApi,
  key: string,
  start: Glance,
  pixels: readonly MarkPoint[],
): string | null => {
  const aimed = api.computer.aim(key, pixels)

  if ('refusal' in aimed) return aimed.refusal

  return windowsChangedAt(start, api.computer.glance(), pixels.map(aimed.toScreen))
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
  api: WalkthroughApi,
  call: NativeCall,
  previous: ComputerAnswer | null,
): Promise<StepResult> => {
  const key = deskCall(call, stepOf({}, 'screenshot')).key

  if (step.do === 'wait') {
    const seconds = numberArg(step, 'seconds', { min: 0, max: WAIT_STEP_MAX_S, fallback: 1 })

    await LIVE_MOTION.sleep(seconds * 1000, call.signal)

    return { line: `Waited ${seconds} s.` }
  }

  if (step.do === 'highlight') {
    const [from, to] = pointsOf(step)
    const outcome = await api.desk.highlight(
      key,
      [from ?? { x: 0, y: 0 }, to ?? { x: 0, y: 0 }],
      stringArg(step, 'say', true),
      booleanArg(step, 'keep', false),
    )

    return 'note' in outcome ? { line: outcome.note } : { line: outcome.refusal, stop: true }
  }

  const answer = await COMPUTER_ACTIONS[step.do](step, api.computer, call)
  const said = partsOf(answer.text).said

  if (answer.isRefusal) return { line: said, answer, stop: true }

  // Снимок до байта тот же - шаг ничего не поменял: дальше шли бы по экрану, которого нет.
  const isStill = previous !== null && step.do !== 'move'

  return isStill && previous.picture.data === answer.picture.data
    ? { line: `${said} It changed nothing on the screen.`, answer, stop: true }
    : { line: said, answer }
}

/**
 * Кусок показа одним вызовом (ADR 0138): подсветки с их словами и действия Computer Use по очереди,
 * по одному снимку модели. Каждый шаг ждёт прозвучавших слов, как отдельный инструмент; первый
 * отказ, шаг без перемены на экране или окно, открывшееся там, куда целит следующий шаг, кусок
 * останавливают. Ответ - что сделано по шагам и один снимок в конце: кругов к модели в разы меньше.
 */
export const showOutput = async (
  args: Record<string, unknown>,
  api: WalkthroughApi,
  call: NativeCall,
): Promise<ToolOutput> => {
  const steps = stepsArg(args)
  const key = deskCall(call, stepOf({}, 'screenshot')).key
  const start = api.computer.glance()
  const lines: string[] = []
  let last: ComputerAnswer | null = null
  let isStopped = false
  let hasShot = false

  for (const [index, step] of steps.entries()) {
    const points = pointsOf(step)
    const moved = index > 0 && points.length > 0 ? movedSince(api, key, start, points) : null
    const result: StepResult = moved
      ? { line: moved, stop: true }
      : await runSafely(() => runStep(step, api, call, last))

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

  // Последний шаг не снимал экран (подсветка, пауза, остановка до действия) - снять сейчас.
  const final =
    hasShot && last
      ? last
      : await api.computer.screenshot(deskCall(call, stepOf({}, 'screenshot')), null, 0)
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

/** Поля шага: у каждого вида - свои, остальные он не читает. */
const STEP_PROPERTIES = {
  do: { type: 'string', enum: KINDS },
  x: {
    ...NUMBER,
    description: 'click, move, scroll, drag: X in pixels of your latest screenshot.',
  },
  y: NUMBER,
  to_x: { ...NUMBER, description: 'drag: where to let go.' },
  to_y: NUMBER,
  x0: { ...NUMBER, description: 'highlight: the box, like the highlight tool.' },
  y0: NUMBER,
  x1: NUMBER,
  y1: NUMBER,
  say: { type: 'string', description: 'highlight: its spoken words, required.' },
  keep: { type: 'boolean' },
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
  seconds: { ...NUMBER, description: `wait: up to ${WAIT_STEP_MAX_S}.` },
  intent: { type: 'string', description: 'Why this step, a few words for the user.' },
} as const

/** Инструмент куска показа: нажимает и печатает, поэтому спрашивается, как действия Computer Use. */
export const SHOW_TOOL: NativeTool<WalkthroughApi> = {
  name: 'show',
  description: `Run a short piece of the walkthrough in one call: up to ${STEPS_MAX} steps in order, each a highlight with its say or a Computer Use action (click, type, key, scroll, drag, move) or a wait. All points are pixels of your latest screenshot, so put in one piece only what you see on it. Each step goes after the words before it, like the single tools. The piece stops at a refused step, a step that changed nothing on the screen, or a point where a window opened, closed or moved since your screenshot. The answer lists what each step did, with one screenshot at the end: look at it before the next piece.`,
  access: 'write',
  inputSchema: {
    type: 'object',
    properties: {
      steps: {
        type: 'array',
        maxItems: STEPS_MAX,
        items: { type: 'object', properties: STEP_PROPERTIES, required: ['do'] },
      },
    },
    required: ['steps'],
  },
  run: showOutput,
}
