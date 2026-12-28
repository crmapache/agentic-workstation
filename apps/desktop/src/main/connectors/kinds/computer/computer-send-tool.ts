import { stringArg, ArgumentError, stringListArg } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { PLATFORM_KEYMAP } from '../../../computer/computer-keys'
import { sendsByKey } from '../../../computer/screen-send-guards'
import { NO_APPROVAL, FILES_PROPERTY, APPROVAL_PROPERTY } from '../../../send-gate/send-check'
import {
  schema,
  stepOf,
  chordArg,
  deskCall,
  pointArg,
  expectArg,
  POINT_PROPERTIES,
} from './computer-args'

/**
 * Отправка сообщения людям на экране (ADR 0240) - ступень `outbound`: её включает человек.
 * Единственный путь Computer Use отправить сообщение: обычные клик по кнопке отправки и Return
 * при набранном тексте отказывают (screen-send-guards.ts), а send прямо перед нажатием сверяет
 * поле, вложения и переписку (screen-send.ts).
 */
export const computerSendTool = (
  answer: (result: ComputerAnswer) => unknown,
  after: string,
): NativeTool<ComputerAgent> => ({
  name: 'send',
  description: `Send a message or comment to people that the user approved - the way to send one on screen: click its send button (x, y and expect) or press the field's send key (keys: "return", "cmd+return"). Type the message first with type. Right before the press it reads the focused field and the conversation around it and checks: the field holds exactly text, character for character; the approved files are shown and no other new ones; nothing new came into the conversation since you started typing. Anything off - nothing is sent and the answer says what. New messages from people - tell the user and send only after they approve again; the new lines are something else - call send again, the approval stands. An app that does not report its field text can't send this way: ask the user to send. ${after}`,
  access: 'outbound',
  inputSchema: schema(
    {
      text: { type: 'string', description: 'The whole message exactly as the user approved it.' },
      ...POINT_PROPERTIES,
      expect: {
        type: 'string',
        description: 'With x, y: the label of the send button, like "Send".',
      },
      keys: {
        type: 'string',
        description: 'Instead of a button: the key that sends from the field.',
      },
      ...FILES_PROPERTY,
      ...APPROVAL_PROPERTY,
    },
    ['text', 'approval'],
  ),
  run: async (args, agent, call) => {
    if (!stringArg(args, 'approval')) throw new ArgumentError(NO_APPROVAL)

    const text = typeof args['text'] === 'string' ? args['text'] : ''
    const keys = stringArg(args, 'keys')
    const hasPoint = args['x'] !== undefined || args['y'] !== undefined

    if (!text.trim()) throw new ArgumentError('"text" is required: the approved message.')

    if (hasPoint === Boolean(keys)) {
      throw new ArgumentError('Pass x, y and expect of the send button, or keys - one of them.')
    }

    const at = hasPoint ? pointArg(args) : null
    const { expect } = expectArg(args)
    const chord = keys ? chordArg(keys) : null

    if (at && !expect) {
      throw new ArgumentError('"expect" is required with x, y: the label of the send button.')
    }

    if (keys && !(chord && sendsByKey(chord, PLATFORM_KEYMAP))) {
      throw new ArgumentError(
        '"keys" must be the key that sends from the field: "return" or "cmd+return".',
      )
    }

    const named = stringListArg(args, 'files')
    // В проекте с замком - только проверенные файлы, чьи карточки человек уже видел (ADR 0302).
    const files = call.files
      ? (await call.files.takeApproved(named)).map((entry) => entry.name)
      : named
    const request = { text, files, at, expect, chord }

    return answer(await agent.send(deskCall(call, stepOf(args, 'send')), request))
  },
})
