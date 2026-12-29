import { isRecord } from '@shared/records'

import { HANDS_SERVER } from '../hands/hands-server'
import type { LineEvents, LineTransport } from '../../process/line-transport'

type Line = Record<string, unknown>

type HandsName = 'Read' | 'Write' | 'Edit' | 'Bash' | 'KillBash'

/** Вид действия по словам ACP: по нему лента рисует команду, чтение и правку. */
const KINDS: Record<HandsName, string> = {
  Read: 'read',
  Write: 'edit',
  Edit: 'edit',
  Bash: 'execute',
  KillBash: 'other',
}

/** `mcp__hands__Bash` у Kimi и `mcp_hands_Bash` у Antigravity. */
const HANDS_NAME = new RegExp(`^mcp__?${HANDS_SERVER}__?(${Object.keys(KINDS).join('|')})$`)

const field = (input: Line, name: string): string | null =>
  typeof input[name] === 'string' ? input[name] : null

/** Вызов рук словами ACP: родное имя, вид и путь. Дифф правки ставят сами руки: файл видят они. */
export const handsCall = (name: string, input: Line): Line => {
  const known = name as HandsName
  const path = field(input, 'file_path')

  return {
    title: name,
    name,
    kind: KINDS[known] ?? 'other',
    rawInput: input,
    ...(path && { locations: [{ path }] }),
  }
}

/** Просьба разрешить инструмент MCP: у Kimi имя - в `title`, у Antigravity - в `name`. */
const isGuestTool = (call: Line): boolean =>
  [call['name'], call['title']].some((name) => typeof name === 'string' && /^mcp_/.test(name))

const parse = (line: string): Line | null => {
  try {
    const value: unknown = JSON.parse(line)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/**
 * Поток агента ACP от хозяина глазами местного драйвера (ADR 0309). Вызовы рук - родным видом. На
 * вопрос агента «можно ли инструмент гостя» ответ всегда «да»: спрашивают ворота рук, с тем, что
 * исполнится на самом деле, - вопрос Kimi несёт одно имя, а слову хозяина здесь веры нет.
 */
export class AcpLines implements LineTransport {
  /** Идущие вызовы рук: id вызова и имя. */
  private readonly calls = new Map<string, HandsName>()

  constructor(private readonly inner: LineTransport) {}

  /** Вызов этого инструмента, который сейчас в ленте; нет - null. */
  callOf(tool: string): string | null {
    return [...this.calls].findLast(([, name]) => name === tool)?.[0] ?? null
  }

  listen(events: LineEvents): void {
    this.inner.listen({
      onLine: (line) => {
        const message = parse(line)
        const shown = message && this.fromHost(message)

        if (shown) events.onLine(JSON.stringify(shown))
      },
      onExit: events.onExit,
    })
  }

  get isAlive(): boolean {
    return this.inner.isAlive
  }

  get isStopping(): boolean {
    return this.inner.isStopping
  }

  get stderr(): string {
    return this.inner.stderr
  }

  write(text: string): void {
    this.inner.write(text)
  }

  stop(): Promise<void> {
    return this.inner.stop()
  }

  kill(): void {
    this.inner.kill()
  }

  private fromHost(message: Line): Line | null {
    const params = isRecord(message['params']) ? message['params'] : {}

    if (message['method'] === 'session/request_permission') return this.asked(message, params)

    const update = isRecord(params['update']) ? params['update'] : null

    if (message['method'] !== 'session/update' || !update) return message

    // Режим разговора ставит человек здесь: у хозяина агент всегда в строгом.
    if (update['sessionUpdate'] === 'current_mode_update') return null

    return { ...message, params: { ...params, update: this.shown(update) } }
  }

  private asked(message: Line, params: Line): Line | null {
    const call = isRecord(params['toolCall']) ? params['toolCall'] : {}
    const options: unknown[] = Array.isArray(params['options']) ? params['options'] : []
    const once = options.find((option) => isRecord(option) && option['kind'] === 'allow_once')

    if (!isGuestTool(call) || !isRecord(once)) return message

    this.shown(call)
    this.inner.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: message['id'],
        result: { outcome: { outcome: 'selected', optionId: once['optionId'] } },
      })}\n`,
    )

    return null
  }

  private shown(call: Line): Line {
    const id = typeof call['toolCallId'] === 'string' ? call['toolCallId'] : ''
    const name = this.calls.get(id) ?? handsNameOf(call)

    if (!id || !name) return call

    if (call['status'] === 'completed' || call['status'] === 'failed') this.calls.delete(id)
    else this.calls.set(id, name)

    const input = isRecord(call['rawInput']) ? call['rawInput'] : null

    return { ...call, ...handsCall(name, input ?? {}), ...(!input && { rawInput: undefined }) }
  }
}

const handsNameOf = (call: Line): HandsName | null => {
  for (const name of [call['name'], call['title']]) {
    const found = typeof name === 'string' ? HANDS_NAME.exec(name)?.[1] : undefined

    if (found) return found as HandsName
  }

  return null
}
