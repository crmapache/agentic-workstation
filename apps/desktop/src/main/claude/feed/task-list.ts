import type { TaskEntry, TaskState } from '@shared/conversation-feed'
import { isRecord } from '@shared/records'

import { recordField, stringField, recordsField } from '../cli/cli-messages'

const TASK_STATES = new Set<string>(['pending', 'in_progress', 'completed'])

const toState = (value: string): TaskState =>
  TASK_STATES.has(value) ? (value as TaskState) : 'pending'

/**
 * Список задач разговора - так, как его ведёт модель. TodoWrite присылает список
 * целиком, TaskCreate добавляет задачу (номер известен только из результата),
 * TaskUpdate меняет одну по номеру. Окно рисует его панелью над полем ввода.
 *
 * Трекер CLI ведёт один список на всю сессию, а панель отвечает «как идёт то, что я
 * попросил», поэтому границу проводит сообщение человека - но помечает список, а не
 * выбрасывает (как в ACC): «+» посреди работы - тоже сообщение, и TaskUpdate по прежним
 * номерам должен находить задачи. Помечается только сделанный целиком список: первая новая
 * задача после пометки начинает его заново - агент планирует следующий запрос. Пока в списке
 * есть несделанное, сообщение человека - это ещё задача вдогонку («и ещё добавь кнопку»), и
 * новая задача дописывается к плану: заменив его, панель спрятала бы половину работы, которую
 * агент ещё делает.
 */
export class TaskList {
  private entries: TaskEntry[] = []
  /** Созданные задачи ждут номера из результата вызова. */
  private readonly awaitingId = new Map<string, TaskEntry>()
  /** Список остался от прошлого запроса: первая новая задача его заменит. */
  private carried = false

  get tasks(): TaskEntry[] {
    return this.entries
  }

  /** Вызовы из содержимого ответа основного потока. true - список изменился. */
  applyContent(content: unknown): boolean {
    let changed = false

    for (const block of Array.isArray(content) ? content.filter(isRecord) : []) {
      if (block['type'] !== 'tool_use') continue

      const input = recordField(block, 'input')
      const applied = this.applyToolUse(stringField(block, 'id'), stringField(block, 'name'), input)

      changed ||= applied
    }

    return changed
  }

  /** Вызов инструмента. true - список изменился. */
  applyToolUse(toolUseId: string, name: string, input: Record<string, unknown>): boolean {
    if (name === 'TodoWrite') {
      this.entries = recordsField(input, 'todos').map((todo, index) => ({
        id: String(index + 1),
        subject: stringField(todo, 'content'),
        activeForm: stringField(todo, 'activeForm'),
        state: toState(stringField(todo, 'status')),
      }))
      this.carried = false

      return true
    }

    if (name === 'TaskCreate') {
      this.awaitingId.set(toolUseId, {
        id: '',
        subject: stringField(input, 'subject'),
        activeForm: stringField(input, 'activeForm'),
        state: 'pending',
      })

      return false
    }

    if (name === 'TaskUpdate') return this.update(input)

    return false
  }

  /** Результат вызова: у TaskCreate в нём номер новой задачи. true - список изменился. */
  applyToolResult(toolUseId: string, structured: unknown, text: string): boolean {
    const created = this.awaitingId.get(toolUseId)

    if (!created) return false

    this.awaitingId.delete(toolUseId)

    const fromStructure = isRecord(structured)
      ? stringField(recordField(structured, 'task'), 'id')
      : ''
    const id = fromStructure || /Task #(\d+) created/.exec(text)?.[1] || ''

    if (!id) return false

    const kept = this.carried ? [] : this.entries.filter((entry) => entry.id !== id)

    this.entries = [...kept, { ...created, id }]
    this.carried = false

    return true
  }

  /**
   * Сообщение человека - граница запросов, если список сделан целиком: он остаётся, но первая
   * новая задача начнёт следующий. Несделанный не помечается: задачи вдогонку дописываются к
   * нему. Пустой помечать незачем.
   */
  markCarried(): void {
    this.carried =
      this.entries.length > 0 && this.entries.every((entry) => entry.state === 'completed')
  }

  clear(): void {
    this.entries = []
    this.awaitingId.clear()
    this.carried = false
  }

  /** Вернуть список, каким он был (откат разговора к сообщению). */
  restore(entries: readonly TaskEntry[]): void {
    this.entries = [...entries]
    this.awaitingId.clear()
    this.carried = false
  }

  private update(input: Record<string, unknown>): boolean {
    const id = stringField(input, 'taskId')
    const status = stringField(input, 'status')

    if (!this.entries.some((entry) => entry.id === id)) return false

    // Агент тронул прежнюю задачу - работа над ней идёт дальше, и список - этого запроса:
    // следующий TaskCreate добавит к нему, а не сотрёт сделанную половину плана.
    this.carried = false

    if (status === 'deleted') {
      this.entries = this.entries.filter((entry) => entry.id !== id)

      return true
    }

    this.entries = this.entries.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            state: status ? toState(status) : entry.state,
            subject: stringField(input, 'subject') || entry.subject,
            activeForm: stringField(input, 'activeForm') || entry.activeForm,
          }
        : entry,
    )

    return true
  }
}
