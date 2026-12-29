import type { PermissionMode } from '@shared/conversation'
import { isRecord } from '@shared/records'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { toolError } from '../../connectors/connector-source'
import type { Environment } from '../../process/shell-env'
import type { ToolGuard } from '../../connectors/gateway/guarded'
import type { FoundHook } from '../../harness/scan/found-item'
import type { HookVerdict } from './hook-run'
import { runHooks } from './hook-run'

export type HooksPlace = {
  projectPath: string
  mode: () => PermissionMode
  session: () => { id: string; transcript: string }
  env: () => Promise<Environment>
}

/** Ответ инструмента модели и он же в виде, который получают хуки. */
export type ToolOutcome = { result: CallToolResult; response: unknown }

/** Простой вывод хука на этих событиях Claude Code отдаёт модели. */
const CONTEXT_EVENTS: readonly string[] = ['UserPromptSubmit', 'SessionStart']

/** Матчер хука: пусто и «*» - любой инструмент, иначе имена через «|» или регулярное выражение. */
const matches = (matcher: string, subject: string): boolean => {
  if (matcher === '' || matcher === '*') return true

  try {
    return new RegExp(`^(?:${matcher})$`).test(subject)
  } catch {
    return false
  }
}

/** Правило `if` хука: `Bash(git *)` - инструмент и маска команды или пути. */
const allows = (rule: string, tool: string, input: unknown): boolean => {
  const [, name, mask] = /^(\w+)(?:\((.*)\))?$/.exec(rule) ?? []

  if (name !== tool) return false
  if (mask === undefined) return true

  const fields = isRecord(input) ? input : {}
  const subject = fields['command'] ?? fields['file_path']
  const pattern = mask.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')

  return typeof subject === 'string' && new RegExp(`^${pattern}$`, 's').test(subject)
}

export const asReminder = (event: string, context: string): string =>
  `<system-reminder>\n${event} hook additional context: ${context}\n</system-reminder>`

/**
 * Хуки гостя в чате на чужом аккаунте (ADR 0309). Claude Code у хозяина их не видит и выполнять не
 * должен, поэтому их запускает эта IDE - на тех же событиях, с теми же именами инструментов и тем же
 * ответом, что у Claude Code здесь. «allow» от хука вопроса не снимает: человека уже спросили.
 */
export class GuestHooks {
  constructor(
    private readonly hooks: readonly FoundHook[],
    private readonly place: HooksPlace,
  ) {}

  has(event: string): boolean {
    return this.hooks.some((hook) => hook.event === event)
  }

  /**
   * Вызов инструмента с хуками вокруг: «нельзя» от хука - отказ модели, его слова - ей же. work получает
   * вход, который хук мог поправить; response - ответ в том виде, в каком его знают хуки.
   */
  async around(
    tool: string,
    input: Record<string, unknown>,
    signal: AbortSignal,
    work: (input: Record<string, unknown>) => Promise<ToolOutcome>,
  ): Promise<CallToolResult> {
    const facts = { tool_name: tool, tool_input: input }
    const before = await this.run('PreToolUse', tool, facts, signal)

    if (before.refusal !== null) return toolError(before.refusal)

    const used = before.input ?? input
    const { result, response } = await work(used)
    // После неудачи у Claude Code идёт другое событие.
    const after = result.isError
      ? null
      : await this.run(
          'PostToolUse',
          tool,
          { tool_name: tool, tool_input: used, tool_response: response },
          signal,
        )
    const notes = [
      before.context && asReminder('PreToolUse', before.context),
      after?.context && asReminder('PostToolUse', after.context),
      after?.refusal && asReminder('PostToolUse', after.refusal),
    ].flatMap((text) => (text ? [{ type: 'text' as const, text }] : []))

    return notes.length > 0 ? { ...result, content: [...result.content, ...notes] } : result
  }

  /** Коннекторы гостя - через его же хуки: страж решает о том, что просил агент. */
  guarding(guard: ToolGuard): ToolGuard {
    return (call, run) =>
      this.around(`mcp__${call.server}__${call.tool}`, call.args, call.signal, async (args) => {
        const result = await guard(call, () => run(args))

        return { result, response: result.content }
      })
  }

  onStart(source: 'startup' | 'resume' | 'clear', signal?: AbortSignal): Promise<HookVerdict> {
    return this.run('SessionStart', source, { source }, signal)
  }

  onPrompt(prompt: string, signal?: AbortSignal): Promise<HookVerdict> {
    return this.run('UserPromptSubmit', '', { prompt }, signal)
  }

  /** isRepeat - ход уже продолжен по слову хука: сам хук по этому полю решает, хватит ли. */
  onStop(isRepeat: boolean, lastMessage: string, signal?: AbortSignal): Promise<HookVerdict> {
    const facts = { stop_hook_active: isRepeat, last_assistant_message: lastMessage }

    return this.run('Stop', '', facts, signal)
  }

  private async run(
    event: string,
    subject: string,
    facts: object,
    signal?: AbortSignal,
  ): Promise<HookVerdict> {
    const input = 'tool_input' in facts ? facts.tool_input : null
    const due = this.hooks.filter(
      // У событий без предмета (сообщение, конец хода) матчера нет.
      (hook) =>
        hook.event === event &&
        (subject === '' || matches(hook.matcher, subject)) &&
        (hook.only === '' || allows(hook.only, subject, input)),
    )

    if (due.length === 0) return { refusal: null, context: '', input: null }

    const { projectPath, mode, session, env } = this.place
    const { id, transcript } = session()

    return runHooks(
      due,
      {
        session_id: id,
        transcript_path: transcript,
        cwd: projectPath,
        permission_mode: mode(),
        hook_event_name: event,
        ...facts,
      },
      {
        cwd: projectPath,
        env: { ...(await env()), CLAUDE_PROJECT_DIR: projectPath },
        event,
        isContext: CONTEXT_EVENTS.includes(event),
        signal,
      },
    )
  }
}
