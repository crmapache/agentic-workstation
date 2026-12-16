import { stringArg, booleanArg } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import { stepOf, deskCall, pointArg } from '../computer/computer-args'
import {
  runSteps,
  stepsArg,
  STEPS_MAX,
  stepsSchema,
  STEP_PROPERTIES,
  COMPUTER_STEP_KINDS,
} from '../computer/computer-steps'
import type { Step, ExtraStep } from '../computer/computer-steps'
import type { WalkthroughApi } from './walkthrough-tools'

/** Подсветка с её словами: свой вид шага показа сверх действий Computer Use (ADR 0135). */
const highlightStep = (api: WalkthroughApi): ExtraStep => ({
  kind: 'highlight',
  points: (step: Step) => [pointArg(step, 'x0', 'y0'), pointArg(step, 'x1', 'y1')],
  check: (step: Step) => {
    stringArg(step, 'say', true)
  },
  run: async (step: Step, call: NativeCall) => {
    const key = deskCall(call, stepOf({}, 'screenshot')).key
    const outcome = await api.desk.highlight(
      key,
      [pointArg(step, 'x0', 'y0'), pointArg(step, 'x1', 'y1')],
      stringArg(step, 'say', true),
      booleanArg(step, 'keep', false),
    )

    return 'note' in outcome ? { line: outcome.note } : { line: outcome.refusal, stop: true }
  },
})

/**
 * Кусок показа одним вызовом (ADR 0138): подсветки с их словами и действия Computer Use по очереди,
 * по одному снимку модели - движком цепочки Computer Use (computer-steps.ts). Каждый шаг ждёт
 * прозвучавших слов, как отдельный инструмент.
 */
export const showOutput = async (
  args: Record<string, unknown>,
  api: WalkthroughApi,
  call: NativeCall,
) => {
  const extra = [highlightStep(api)]

  return runSteps(stepsArg(args, extra), api.computer, call, extra)
}

const NUMBER = { type: 'number' } as const

/** Инструмент куска показа: нажимает и печатает, поэтому спрашивается, как действия Computer Use. */
export const SHOW_TOOL: NativeTool<WalkthroughApi> = {
  name: 'show',
  description: `Run a short piece of the walkthrough in one call: up to ${STEPS_MAX} steps in order, each a highlight with its say or a Computer Use action (click, type, key, scroll, drag, move) or a wait. All points are pixels of your latest screenshot, so put in one piece only what you see on it. Each step goes after the words before it, like the single tools. The piece stops at a refused step, a step that changed nothing on the screen, or a point where a window opened, closed or moved since your screenshot. The answer lists what each step did, with one screenshot at the end: look at it before the next piece.`,
  access: 'write',
  inputSchema: stepsSchema(['highlight', ...COMPUTER_STEP_KINDS], {
    x0: { ...NUMBER, description: 'highlight: the box, like the highlight tool.' },
    y0: NUMBER,
    x1: NUMBER,
    y1: NUMBER,
    say: { type: 'string', description: 'highlight: its spoken words, required.' },
    keep: { type: 'boolean' },
    ...STEP_PROPERTIES,
  }),
  run: showOutput,
}
