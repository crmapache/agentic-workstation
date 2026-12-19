import { numberArg, stringArg } from '../native-tools'
import type { NativeCall } from '../native-tools'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { ComputerError } from '../../../computer/computer-error'
import { WHEEL_NOTCH_PX, WHEEL_NOTCHES_MAX } from '../../../computer/computer.constants'
import {
  stepOf,
  chordArg,
  deskCall,
  oneOfArg,
  pointArg,
  typeArgs,
  expectArg,
} from './computer-args'
import { typeSecretOnScreen } from './computer-secret'

export const DIRECTIONS = ['up', 'down', 'left', 'right'] as const

export const BUTTONS = ['left', 'right', 'middle'] as const

type Action = (
  args: Record<string, unknown>,
  agent: ComputerAgent,
  call: NativeCall,
) => Promise<ComputerAnswer>

/**
 * Действия Computer Use мышью и клавиатурой по аргументам инструмента (ADR 0057): их зовут и
 * инструменты сервера computer, и шаги показа Walkthrough одним вызовом (ADR 0138) - разбор и
 * проверки одни.
 */
export const COMPUTER_ACTIONS = {
  click: (args, agent, call) =>
    agent.click(deskCall(call, stepOf(args, 'click')), pointArg(args), {
      button: oneOfArg(args, 'button', BUTTONS, 'left'),
      count: numberArg(args, 'clicks', { min: 1, max: 3, fallback: 1 }),
      chord: chordArg(stringArg(args, 'modifiers')),
      ...expectArg(args),
    }),
  move: (args, agent, call) => agent.move(deskCall(call, stepOf(args, 'move')), pointArg(args)),
  drag: (args, agent, call) =>
    agent.drag(
      deskCall(call, stepOf(args, 'drag')),
      pointArg(args),
      pointArg(args, 'to_x', 'to_y'),
    ),
  scroll: (args, agent, call) => {
    const direction = oneOfArg(args, 'direction', DIRECTIONS, 'down')
    const amount = numberArg(args, 'amount', { min: 1, max: WHEEL_NOTCHES_MAX, fallback: 5 })
    const pixels = amount * WHEEL_NOTCH_PX
    const sign = direction === 'up' || direction === 'left' ? -1 : 1
    const isVertical = direction === 'up' || direction === 'down'

    return agent.scroll(deskCall(call, stepOf(args, 'scroll', direction)), pointArg(args), {
      down: isVertical ? sign * pixels : 0,
      right: isVertical ? 0 : sign * pixels,
    })
  },
  type: (args, agent, call) => {
    // Секрет хранилища (ADR 0168): значение печатает главный процесс, модели - только «набрано».
    if (args['secret'] !== undefined) return typeSecretOnScreen(args, agent, call)

    const { text, submit } = typeArgs(args)

    return agent.type(deskCall(call, stepOf(args, 'type')), text, submit)
  },
  key: (args, agent, call) => {
    const keys = stringArg(args, 'keys', true)
    const chord = chordArg(keys)

    if (!chord) throw new ComputerError('failed', '"keys" is empty.')

    const repeat = numberArg(args, 'repeat', { min: 1, max: 20, fallback: 1 })

    return agent.key(deskCall(call, stepOf(args, 'key', keys)), chord, keys, repeat)
  },
} satisfies Record<string, Action>

export type ComputerActionName = keyof typeof COMPUTER_ACTIONS
