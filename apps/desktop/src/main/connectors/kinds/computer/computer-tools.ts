import { numberArg, stringArg, booleanArg, ToolOutput, NativeSource } from '../native-tools'
import type { NativeTool } from '../native-tools'
import { SECRET_PROPERTY } from '../browser/browser-secret'
import type { AttachmentLink } from '../../../attachments/attachment-desk'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { ComputerError } from '../../../computer/computer-error'
import { WAIT_MAX_S, WHEEL_NOTCHES_MAX } from '../../../computer/computer.constants'
import { SecretError } from '../../../secrets/secret-access'
import type { SecretsLink } from '../../../secrets/secrets-link'
import { BUTTONS, DIRECTIONS, COMPUTER_ACTIONS } from './computer-actions'
import {
  schema,
  stepOf,
  deskKey,
  deskCall,
  pointArg,
  DONE_PROPERTY,
  POINT_PROPERTIES,
} from './computer-args'
import { computerAttachTool } from './computer-attach-tool'
import { computerSendTool } from './computer-send-tool'
import {
  runSteps,
  stepsArg,
  STEPS_MAX,
  stepsSchema,
  STEP_PROPERTIES,
  COMPUTER_STEP_KINDS,
} from './computer-steps'

/** Снимок с подписью - картинкой и текстом, как его отдаёт MCP. */
export const answer = ({ picture, text, isRefusal }: ComputerAnswer) =>
  new ToolOutput({
    content: [
      { type: 'image', data: picture.data, mimeType: picture.mimeType },
      { type: 'text', text },
    ],
    ...(isRefusal ? { isError: true } : {}),
  })

const AFTER = 'Returns a screenshot once the screen settles.'

/**
 * Инструмент, чей вызов модель может назвать последним (done, ADR 0253): сделан - экран человека
 * свободен сразу. Отказ и ошибка - не последний шаг: модель сейчас придёт снова.
 */
const releasing = (tool: NativeTool<ComputerAgent>): NativeTool<ComputerAgent> => ({
  ...tool,
  run: async (args, agent, call) => {
    const isLast = booleanArg(args, 'done', false)
    const output = await tool.run(args, agent, call)
    const isRefused = output instanceof ToolOutput && output.result.isError === true

    if (isLast && !isRefused) agent.done(deskKey(call))

    return output
  },
})

/**
 * Инструменты Computer Use (ADR 0057): снимок и его область - чтение, действия мышью и
 * клавиатурой - запись, отправка сообщения людям - send, ступень `outbound` (ADR 0240): обычные
 * клик и Return набранное в поле сообщения не отправляют.
 */
const TOOLS: readonly NativeTool<ComputerAgent>[] = [
  {
    name: 'screenshot',
    description:
      "Take a screenshot of one display of the user's computer. Coordinates of every action are pixels of your latest screenshot.",
    access: 'read',
    inputSchema: schema({
      display: {
        type: 'number',
        description:
          'Display number, 1 is the main one. Default: the display of your previous screenshot, or the one with the mouse.',
      },
      wait: {
        type: 'number',
        description: `Wait up to this many seconds, at most ${WAIT_MAX_S}, for something to happen on the screen (a page loads, an app opens): the screenshot comes as soon as the screen changes and settles.`,
      },
    }),
    run: async (args, agent, call) => {
      const display = numberArg(args, 'display', { min: 1, max: 16, fallback: 0 })
      const wait = numberArg(args, 'wait', { min: 0, max: WAIT_MAX_S, fallback: 0 })

      return answer(
        await agent.screenshot(
          deskCall(call, stepOf(args, 'screenshot')),
          display || null,
          wait * 1000,
        ),
      )
    },
  },
  {
    name: 'zoom',
    description:
      'See a region of your latest screenshot at full screen detail: small text, icons. x0, y0 - x1, y1 are its pixels.',
    access: 'read',
    inputSchema: schema(
      {
        x0: { type: 'number' },
        y0: { type: 'number' },
        x1: { type: 'number' },
        y1: { type: 'number' },
      },
      ['x0', 'y0', 'x1', 'y1'],
    ),
    run: async (args, agent, call) => {
      const from = pointArg(args, 'x0', 'y0')
      const to = pointArg(args, 'x1', 'y1')
      const picture = await agent.zoom(deskCall(call, stepOf(args, 'zoom')), [
        from.x,
        from.y,
        to.x,
        to.y,
      ])

      return new ToolOutput({
        content: [{ type: 'image', data: picture.data, mimeType: picture.mimeType }],
      })
    },
  },
  {
    // Проверка попадания (ADR 0119): кнопка, пункт меню, ссылка или поле - только с expect;
    // ответ говорит, что нажато, а не координаты.
    name: 'click',
    description: `Move the mouse to a point like a person and click. Right before the press it checks what is under the pointer: a button, menu item, link or field needs expect, and a mismatch is not clicked. The answer names what was clicked: check it is what you meant. ${AFTER}`,
    access: 'write',
    inputSchema: schema(
      {
        ...POINT_PROPERTIES,
        expect: {
          type: 'string',
          description:
            'The whole label of what you mean to click, like "Save" or "7": the press goes only if the element under the pointer has exactly this name (case, extra spaces and a trailing "…" or ":" do not matter).',
        },
        button: { type: 'string', enum: BUTTONS, description: 'Default: left.' },
        clicks: {
          type: 'number',
          description: '2 - double click, 3 - triple click. Default: 1.',
        },
        modifiers: {
          type: 'string',
          description:
            'Keys held during the click, like "cmd" or "shift+option" (on Windows cmd is Ctrl).',
        },
      },
      ['x', 'y'],
    ),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.click(args, agent, call)),
  },
  {
    name: 'move',
    description: `Move the mouse to a point without clicking: hover menus, tooltips. ${AFTER}`,
    access: 'write',
    inputSchema: schema(POINT_PROPERTIES, ['x', 'y']),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.move(args, agent, call)),
  },
  {
    name: 'drag',
    description: `Press at x, y, drag to to_x, to_y and let go. ${AFTER}`,
    access: 'write',
    inputSchema: schema(
      {
        ...POINT_PROPERTIES,
        to_x: { type: 'number', description: 'Where to let go, X.' },
        to_y: { type: 'number', description: 'Where to let go, Y.' },
      },
      ['x', 'y', 'to_x', 'to_y'],
    ),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.drag(args, agent, call)),
  },
  {
    name: 'scroll',
    description: `Scroll with the mouse wheel over a point. ${AFTER}`,
    access: 'write',
    inputSchema: schema(
      {
        ...POINT_PROPERTIES,
        direction: { type: 'string', enum: DIRECTIONS },
        amount: {
          type: 'number',
          description: `Wheel notches, 1 to ${WHEEL_NOTCHES_MAX}. Default: 5.`,
        },
      },
      ['x', 'y', 'direction'],
    ),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.scroll(args, agent, call)),
  },
  {
    // Перевод строки - Shift+Return, многострочный текст с submit - отказ (ADR 0095): сообщение
    // людям не уходит вслепую, модель сверяет его по снимку до Return.
    name: 'type',
    description: `Type text into whatever has the keyboard focus (a vault secret: secret instead of text - it goes into a password field). A line break in text is Shift+Return (a blank line is two), never a bare Return, so a chat does not send early. Check the field in the screenshot - the text, the lines, the right chat; a message to people goes only with send, after the user approves the text. submit presses Return after one-line text, not in a message field. ${AFTER}`,
    access: 'write',
    inputSchema: schema(
      {
        text: { type: 'string' },
        ...SECRET_PROPERTY,
        submit: { type: 'boolean', description: 'Press Return after one-line text.' },
      },
      [],
    ),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.type(args, agent, call)),
  },
  {
    name: 'key',
    description: `Press a key or a combination: "return", "escape", "cmd+t", "cmd+shift+4", "page_down" (on Windows cmd is Ctrl, win is the Windows key). ${AFTER}`,
    access: 'write',
    inputSchema: schema(
      {
        keys: { type: 'string' },
        repeat: { type: 'number', description: 'How many times, up to 20. Default: 1.' },
      },
      ['keys'],
    ),
    run: async (args, agent, call) => answer(await COMPUTER_ACTIONS.key(args, agent, call)),
  },
  {
    // Цепочка по одному снимку (ADR 0216): кругов к модели и снимков в разговоре в разы меньше.
    name: 'steps',
    description: `Do up to ${STEPS_MAX} actions in one call, in order: click, type, key, scroll, drag, move, or wait (ends as soon as the screen settles). Use it for what you can plan from your latest screenshot - click a field, type, press Return; open a menu you can see and pick in it - instead of one call per action. Points are pixels of that screenshot. Each step gets the checks of the single tool; the run stops at a refused step, a step that changed nothing on the screen, or a point where a window opened, closed or moved since your screenshot. The answer lists what each step did, with one screenshot at the end.`,
    access: 'write',
    inputSchema: stepsSchema(COMPUTER_STEP_KINDS, STEP_PROPERTIES, {
      intent: STEP_PROPERTIES.intent,
      done: DONE_PROPERTY,
    }),
    run: (args, agent, call) => runSteps(stepsArg(args), agent, call),
  },
  {
    name: 'open_app',
    description: `Open an app or bring it to the front by its name, like "Google Chrome" or "System Settings" (on Windows - as named in the Start menu). ${AFTER}`,
    access: 'write',
    inputSchema: schema({ name: { type: 'string' } }, ['name']),
    run: async (args, agent, call) => {
      const name = stringArg(args, 'name', true)

      return answer(await agent.openApp(deskCall(call, stepOf(args, 'open_app', name)), name))
    },
  },
  computerAttachTool(answer, AFTER),
  computerSendTool(answer, AFTER),
]

/** Те же инструменты, у которых вызов можно назвать последним (done, ADR 0253). */
export const COMPUTER_TOOLS: readonly NativeTool<ComputerAgent>[] = TOOLS.map(releasing)

/**
 * Источник коннектора Computer: инструменты над агентом IDE; работа разговора встала или он
 * кончился - компьютер свободен.
 */
export const createComputerSource = (
  agent: ComputerAgent,
  idle: () => void,
  secrets: SecretsLink | null = null,
  attachments: AttachmentLink | null = null,
) =>
  new NativeSource(COMPUTER_TOOLS, agent, [ComputerError, SecretError], {
    secrets,
    attachments,
    release: (launch) => agent.release(launch.conversationId ?? launch.id),
    idle: (conversationId) => agent.idle(conversationId),
    endConversation: (conversationId) => agent.endConversation(conversationId),
    dispose: () => {
      idle()

      return Promise.resolve()
    },
  })
