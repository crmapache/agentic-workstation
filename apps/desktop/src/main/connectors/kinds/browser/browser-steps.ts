import { ToolOutput, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { BrowserAgent } from '../../../browser/browser-agent'
import { BrowserError } from '../../../browser/browser-error'
import { KeyComboError } from '../../../browser/page-keys'
import { pageHeader } from '../../../browser/page-read'
import { scrollLine } from '../../../browser/page-scroll-info'
import { tabArg, agentCall, TAB_PROPERTY } from './browser-args'
import { BROWSER_INPUT_TOOLS } from './browser-input-tools'
import { BROWSER_PAGE_TOOLS } from './browser-page-tools'

/**
 * Несколько действий в браузере одним вызовом (ADR 0216): по одному снимку модель делает цепочку
 * - кликнуть по ссылке, набрать в поиск, нажать Enter, подождать - тем же кодом, что отдельные
 * инструменты (их проверки, темп руки, ожидание страницы), а ответ один. Ссылки шагов - из
 * последнего снимка: страница ушла на другой адрес - ссылки сброшены, и следующий шаг по ссылке
 * откажет сам, остановив цепочку.
 */

const STEPS_MAX = 8

/** Виды шагов - инструменты с тем же именем; загрузки файла нет: это отправка, её включает человек. */
const KINDS = ['click', 'type', 'fill', 'press', 'hover', 'scroll', 'select', 'wait'] as const

const TOOLS = new Map(
  [...BROWSER_INPUT_TOOLS, ...BROWSER_PAGE_TOOLS]
    .filter((tool) => (KINDS as readonly string[]).includes(tool.name))
    .map((tool) => [tool.name, tool]),
)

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

  return steps
}

/** Ошибки, понятные модели: шаг не сделан, цепочка останавливается с его словами. */
const isExplained = (error: unknown) =>
  error instanceof BrowserError || error instanceof ArgumentError || error instanceof KeyComboError

/** Что сделал шаг - коротко: ответ инструмента без вкладки и адреса (они - в конце). */
const lineOf = (value: unknown): string => {
  if (typeof value === 'string') return value

  // Ответ текстом (ожидание): его слова и есть строка шага.
  if (value instanceof ToolOutput) {
    return value.result.content.map((part) => (part.type === 'text' ? part.text : '')).join(' ')
  }

  const result = typeof value === 'object' && value !== null ? { ...value } : {}

  for (const key of ['tab', 'url', 'title']) delete (result as Record<string, unknown>)[key]

  return Object.keys(result).length ? JSON.stringify(result) : 'done.'
}

/**
 * Набор в редактор переписки (ADR 0095) отвечает проверкой поля - строки и картинка. Цепочка
 * на нём останавливается: модель сверяет текст до Enter, а не отправляет вслепую.
 */
const FIELD_CHECK_STOP = 'Typed; check the field below before you send it.'

const describeStep = `Each step is one of ${KINDS.join(', ')} with the fields of that tool (ref from your latest snapshot, x,y, text, keys, values, fields, seconds...).`

/** Цепочка действий в одной вкладке. */
export const BROWSER_STEPS_TOOL: NativeTool<BrowserAgent> = {
  name: 'steps',
  description: `Do up to ${STEPS_MAX} actions in one tab in one call, in order, instead of one call per action: like click a search field, type, press Enter, wait. ${describeStep} Each step works like its own tool with the same checks. The run stops at the first step that fails (a ref from before the page changed its address fails too) and after typing into a message editor, so you check the field before sending. The answer lists what each step did, where the tab is and its scroll.`,
  access: 'write',
  inputSchema: {
    type: 'object',
    properties: {
      ...TAB_PROPERTY,
      steps: {
        type: 'array',
        maxItems: STEPS_MAX,
        items: {
          type: 'object',
          properties: { do: { type: 'string', enum: KINDS } },
          required: ['do'],
        },
      },
    },
    required: ['steps'],
  },
  run: async (args, agent, call) => {
    const steps = stepsArg(args)
    const tab = args['tab']
    const lines: string[] = []
    const extra: ToolOutput['result']['content'] = []
    let isStopped = false

    for (const [index, step] of steps.entries()) {
      const tool = TOOLS.get(step.do)

      if (!tool) throw new ArgumentError(`Unknown step "${step.do}".`)

      try {
        const value = await tool.run(
          { ...(tab !== undefined ? { tab } : {}), ...step },
          agent,
          call,
        )

        if (step.do === 'type' && value instanceof ToolOutput) {
          // Проверка поля после набора: показать её и остановиться.
          lines.push(`${index + 1}. ${step.do}: ${FIELD_CHECK_STOP}`)
          extra.push(...value.result.content)
          isStopped = index < steps.length - 1
        } else {
          lines.push(`${index + 1}. ${step.do}: ${lineOf(value)}`)
        }
      } catch (error) {
        if (!isExplained(error)) throw error

        lines.push(`${index + 1}. ${step.do}: ${error.message}`)
        isStopped = true
      }

      if (isStopped) {
        const left = steps.length - index - 1

        if (left === 1) lines.push(`Step ${steps.length} was not done.`)
        if (left > 1) lines.push(`Steps ${index + 2}-${steps.length} were not done.`)

        break
      }
    }

    const page = await agent.page(agentCall(call), tabArg(args))
    const where = [await pageHeader(page), await scrollLine(page)].filter(Boolean).join('\n')

    return new ToolOutput({
      content: [{ type: 'text', text: [...lines, where].join('\n') }, ...extra],
      ...(isStopped ? { isError: true } : {}),
    })
  },
}
