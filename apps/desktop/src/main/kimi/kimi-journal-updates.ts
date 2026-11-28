import { isAbsolute } from 'node:path'

import type {
  AcpToolKind,
  AcpPlanEntry,
  AcpToolContent,
  AcpSessionUpdate,
} from '../acp/protocol/acp-types'

/**
 * Событие хода из журнала Kimi (`context.append_loop_event`) - в обновление ACP, точно таким, каким
 * Kimi 2.7 шлёт его клиенту вживую (`acp-server/events-map.ts`, `convert.ts`): id вызова -
 * `<ход>:<вызов>`, имя - заголовок, дифф правки - из `display`, план - из списка задач. Так лента
 * собирает свой ход Kimi тем же сборщиком и теми же правилами, что и ход клиента.
 */

type Entry = Record<string, unknown>

const isRecord = (value: unknown): value is Entry =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Вид вызова по имени инструмента - как `inferToolKind` у Kimi. */
const kindOf = (name: string): AcpToolKind => {
  switch (name) {
    case 'Read':
    case 'Glob':
    case 'Grep':
      return 'read'
    case 'Write':
    case 'Edit':
      return 'edit'
    case 'Bash':
    case 'Terminal':
      return 'execute'
    case 'WebFetch':
    case 'WebSearch':
      return 'fetch'
    case 'Think':
      return 'think'
    default:
      return 'other'
  }
}

/** Инструменты с путём файла во входе: место вызова для ленты, как у Kimi. */
const FILE_TOOLS = new Set(['Read', 'Write', 'Edit', 'Glob', 'Grep'])

/** Дифф правки из блока показа: `diff` или запись файла с «до» и «после». */
const diffOf = (display: Entry): AcpToolContent | null => {
  const path = text(display['path'])
  const before = display['before']
  const after = display['after']

  if (display['kind'] === 'diff' || (display['kind'] === 'file_io' && after !== undefined)) {
    return typeof after === 'string' && (before === undefined || typeof before === 'string')
      ? { type: 'diff', path, oldText: before ?? null, newText: after }
      : null
  }

  return null
}

/** Место вызова: абсолютный путь из показа, иначе из входа файлового инструмента. */
const locationOf = (name: string, args: unknown, display: Entry): string | null => {
  const shown = text(display['path'])
  const input =
    FILE_TOOLS.has(name) && isRecord(args) ? text(args['file_path'] ?? args['path']) : ''

  return [shown, input].find((path) => path && isAbsolute(path)) ?? null
}

/** Статус задачи Kimi - статус пункта плана ACP. */
const planStatus = (status: string): AcpPlanEntry['status'] => {
  if (status === 'in_progress') return 'in_progress'

  return status === 'done' || status === 'completed' ? 'completed' : 'pending'
}

/** Список задач из показа вызова (`todo_list`) - план ACP; пустой список плана не меняет. */
const planOf = (display: Entry): AcpSessionUpdate | null => {
  const items = Array.isArray(display['items']) ? display['items'].filter(isRecord) : []

  if (display['kind'] !== 'todo_list' || items.length === 0) return null

  return {
    sessionUpdate: 'plan',
    entries: items.map((item) => ({
      content: text(item['title']),
      priority: 'medium',
      status: planStatus(text(item['status'])),
    })),
  }
}

/** Вывод вызова текстом: строка - как есть, куски текста - подряд, прочее - JSON. */
const outputText = (output: unknown): string => {
  if (typeof output === 'string') return output
  if (output === null || output === undefined) return ''

  if (Array.isArray(output) && output.every(isRecord)) {
    const parts = output.filter((part) => part['type'] === 'text').map((part) => text(part['text']))

    if (parts.length > 0) return parts.join('\n')
  }

  try {
    return JSON.stringify(output)
  } catch {
    return ''
  }
}

/** Вызов инструмента начался: `tool_call` и план, если вызов - список задач. */
const toolCallOf = (turnId: string, event: Entry): AcpSessionUpdate[] => {
  const name = text(event['name'])
  const args = event['args']
  const display = isRecord(event['display']) ? event['display'] : {}
  const diff = diffOf(display)
  const location = locationOf(name, args, display)
  const plan = planOf(display)
  const call: AcpSessionUpdate = {
    sessionUpdate: 'tool_call',
    toolCallId: `${turnId}:${text(event['toolCallId'])}`,
    title: text(event['description']) || name,
    kind: kindOf(name),
    status: 'in_progress',
    rawInput: args,
    ...(location && { locations: [{ path: location }] }),
    content: [
      ...(diff ? [diff] : []),
      { type: 'content', content: { type: 'text', text: JSON.stringify(args ?? {}) } },
    ],
  }

  return plan ? [call, plan] : [call]
}

/** Итог вызова: `tool_call_update` со статусом и выводом. */
const toolResultOf = (turnId: string, event: Entry): AcpSessionUpdate => {
  const result = isRecord(event['result']) ? event['result'] : {}
  const output = outputText(result['output'])

  return {
    sessionUpdate: 'tool_call_update',
    toolCallId: `${turnId}:${text(event['toolCallId'])}`,
    status: result['isError'] === true ? 'failed' : 'completed',
    content: output ? [{ type: 'content', content: { type: 'text', text: output } }] : [],
    rawOutput: result['output'],
  }
}

/** Кусок ответа или размышления: скрытое размышление Kimi не показывает и вживую. */
const partOf = (part: Entry): AcpSessionUpdate | null => {
  if (part['type'] === 'text' && text(part['text'])) {
    return {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: text(part['text']) },
    }
  }

  if (part['type'] === 'think' && text(part['think']) && part['hidden'] !== true) {
    return {
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: text(part['think']) },
    }
  }

  return null
}

/** Событие хода из журнала - обновления ACP; шаги, расход и прочее ленте не нужны. */
export const updatesOf = (turnId: string, event: Entry): AcpSessionUpdate[] => {
  switch (event['type']) {
    case 'content.part': {
      const update = isRecord(event['part']) ? partOf(event['part']) : null

      return update ? [update] : []
    }
    case 'tool.call':
      return toolCallOf(turnId, event)
    case 'tool.result':
      return [toolResultOf(turnId, event)]
    default:
      return []
  }
}
