import type { CliMessage } from '../cli/cli-messages'
import { isRecord, numberField, recordField, stringField, recordsField } from '../cli/cli-messages'
import type { PendingEdit, ConversationTally } from './conversation-tally'
import type { DayRecord } from './day-record'
import { isRealModel } from './day-record'
import { editLines, fileKeyOf, isTestPath, writtenLines } from './edit-lines'
import {
  MCP_TOOL,
  TODO_TOOL,
  EDIT_TOOLS,
  MCP_PREFIX,
  WRITE_TOOL,
  LONG_TURN_MS,
  QUICK_TURN_MS,
  MULTI_EDIT_TOOL,
} from './stats.constants'

/** Записать в сегодняшний день проекта разговора. */
export type DayWrite = (change: (day: DayRecord) => void) => void

/** Семейство модели одним словом: «claude-sonnet-5» - Sonnet. */
export const familyOf = (model: string): string => {
  const lower = model.toLowerCase()
  const family = ['opus', 'sonnet', 'haiku', 'fable', 'mythos'].find((name) => lower.includes(name))

  return family ? family[0]?.toUpperCase() + family.slice(1) : model
}

/** Строка подсаженного агента (субагент, его init) - не основной разговор. */
export const isSubagent = (message: CliMessage): boolean =>
  Boolean(message['parent_tool_use_id']) || Boolean(message['task_id'])

const editOf = (name: string, input: Record<string, unknown>): PendingEdit => {
  const path = stringField(input, 'file_path') || stringField(input, 'notebook_path')

  if (name === WRITE_TOOL) {
    return {
      path,
      added: writtenLines(stringField(input, 'content')),
      removed: 0,
      singleLine: false,
    }
  }

  if (name === MULTI_EDIT_TOOL) {
    const changes = recordsField(input, 'edits').map((edit) =>
      editLines(stringField(edit, 'old_string'), stringField(edit, 'new_string')),
    )

    return {
      path,
      added: changes.reduce((sum, change) => sum + change.added, 0),
      removed: changes.reduce((sum, change) => sum + change.removed, 0),
      singleLine: false,
    }
  }

  const change = editLines(stringField(input, 'old_string'), stringField(input, 'new_string'))

  return { path, ...change, singleLine: change.added === 1 && change.removed === 1 }
}

/**
 * Вызов инструмента: счётчик по имени (MCP - одним именем), список задач, выполненный
 * целиком, - одно дело раз, правка - ждёт своего результата.
 */
const noteToolUse = (tally: ConversationTally, block: Record<string, unknown>, write: DayWrite) => {
  const name = stringField(block, 'name')

  if (!name) return

  const counted = name.startsWith(MCP_PREFIX) ? MCP_TOOL : name
  const input = recordField(block, 'input')

  write((day) => {
    day.tools[counted] = (day.tools[counted] ?? 0) + 1
  })

  if (name === TODO_TOOL) {
    const todos = recordsField(input, 'todos')
    const complete = todos.length > 0 && todos.every((todo) => todo['status'] === 'completed')

    if (complete && !tally.todoComplete) write((day) => (day.todosDone += 1))

    tally.todoComplete = complete

    return
  }

  const id = stringField(block, 'id')

  if (id && EDIT_TOOLS.has(name)) tally.pending.set(id, editOf(name, input))
}

/** Ответ модели: его модель (у основного разговора) и вызовы инструментов. */
export const noteAssistant = (tally: ConversationTally, message: CliMessage, write: DayWrite) => {
  const body = recordField(message, 'message')
  const model = stringField(body, 'model')

  if (!isSubagent(message) && isRealModel(model)) tally.lastModel = model

  for (const block of recordsField(body, 'content')) {
    if (block['type'] === 'tool_use') noteToolUse(tally, block, write)
  }
}

/** Результаты вызовов: правка, которая приземлилась (не отказ и не ошибка), идёт в день. */
export const noteToolResults = (tally: ConversationTally, message: CliMessage, write: DayWrite) => {
  const content = recordField(message, 'message')['content']

  if (!Array.isArray(content)) return

  for (const block of content.filter(isRecord)) {
    if (block['type'] !== 'tool_result') continue

    const id = stringField(block, 'tool_use_id')
    const edit = tally.pending.get(id)

    tally.pending.delete(id)

    if (!edit || block['is_error'] === true) continue

    const file = edit.path ? fileKeyOf(edit.path) : ''

    if (file) tally.turnFiles.add(file)
    if (edit.path && isTestPath(edit.path)) tally.touchedTest = true

    write((day) => {
      day.edits += 1
      day.linesAdded += edit.added
      day.linesRemoved += edit.removed
      day.biggestEdit = Math.max(day.biggestEdit, edit.added)

      if (edit.singleLine) day.singleLineEdits += 1
      if (file) day.files.add(file)
    })
  }
}

/**
 * Начало хода основного разговора: новая сессия CLI считает цену с нуля; сколько MCP-
 * серверов подключено и сколько плагинов загружено - отметки дня по большему.
 */
export const noteInit = (tally: ConversationTally, message: CliMessage, write: DayWrite) => {
  const sessionId = stringField(message, 'session_id')

  if (sessionId && sessionId !== tally.sessionId) {
    tally.sessionId = sessionId
    tally.lastCost = 0
  }

  const connected = recordsField(message, 'mcp_servers').filter(
    (server) => server['status'] === 'connected',
  ).length
  const plugins = recordsField(message, 'plugins').length

  if (connected > 0 || plugins > 0) {
    write((day) => {
      day.mcpConnected = Math.max(day.mcpConnected, connected)
      day.plugins = Math.max(day.plugins, plugins)
    })
  }
}

/** Конец хода, как его видит день: длительность, цена, модель, файлы, тест. */
export type TurnEnd = {
  duration: number
  cost: number
  model: string
  files: number
  touchedTest: boolean
}

/**
 * Итог хода основного разговора или null - это не ход: рукопожатие процесса после
 * `--resume` (ноль шагов, пустой итог, не ошибка). Цена хода - на сколько вырос
 * нарастающий итог сессии; итог меньше прошлого - сессия началась заново.
 */
export const turnEndOf = (tally: ConversationTally, result: CliMessage): TurnEnd | null => {
  const handshake =
    numberField(result, 'num_turns') === 0 &&
    !stringField(result, 'result') &&
    result['is_error'] !== true

  if (handshake) return null

  const total = result['total_cost_usd']
  let cost = 0

  if (typeof total === 'number' && Number.isFinite(total)) {
    cost = total < tally.lastCost ? total : total - tally.lastCost
    tally.lastCost = total
  }

  return {
    duration: numberField(result, 'duration_ms'),
    cost,
    model: tally.lastModel ? familyOf(tally.lastModel) : '',
    ...tally.takeTurn(),
  }
}

/** Конец хода - в день; withinHour - сколько ходов кончилось за последний час. */
export const writeTurnEnd = (day: DayRecord, turn: TurnEnd, withinHour: number) => {
  day.turns += 1
  day.turnMillis += turn.duration
  day.longestTurnMillis = Math.max(day.longestTurnMillis, turn.duration)
  day.maxTurnsInHour = Math.max(day.maxTurnsInHour, withinHour)
  day.maxFilesInTurn = Math.max(day.maxFilesInTurn, turn.files)

  if (turn.duration > 0 && turn.duration < QUICK_TURN_MS) day.quickTurns += 1
  if (turn.duration >= LONG_TURN_MS) day.longTurns += 1
  if (turn.touchedTest) day.testTurns += 1
  if (turn.cost > 0) day.cost += turn.cost
  if (turn.model) day.models[turn.model] = (day.models[turn.model] ?? 0) + 1
}
