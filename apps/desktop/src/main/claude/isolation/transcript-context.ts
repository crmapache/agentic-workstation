import { relative, isAbsolute } from 'node:path'

import { isRecord } from '@shared/records'

type Entry = Record<string, unknown>

/**
 * Что в транскрипте Claude Code говорит разговор, а что - харнес, с которым он шёл. CLI 2.1.358
 * хранит в нём тексты инструкций, списки скиллов и агентов, вывод хуков и целые запросы к API и при
 * продолжении шлёт их модели как есть, с какими бы флагами процесс ни подняли (ADR 0319). Без
 * этих строк он рассказывает модели о харнесе заново - уже о нынешнем.
 */

/** Вложения, которые принесли человек и сам ход. Прочее - контекст, и новый вид - тоже. */
const KEPT_ATTACHMENTS: readonly unknown[] = [
  'queued_command',
  'file',
  'image',
  'directory',
  'pdf_reference',
  'compact_file_reference',
  'selected_lines_in_ide',
  'opened_file_in_ide',
  'plan_file_reference',
  'structured_output',
  'task_status',
]

/** Строки разговора и учёт CLI, который до модели не доходит. Незнакомое - прочь. */
const KEPT_LINES: readonly unknown[] = [
  'user',
  'assistant',
  'system',
  'summary',
  'last-prompt',
  'ai-title',
  'custom-title',
  'agent-name',
  'tag',
  'mode',
  'permission-mode',
  'pr-link',
  'queue-operation',
  'file-history-snapshot',
  'file-history-delta',
  'content-replacement',
  'attribution-snapshot',
  'worktree-state',
  'session-owner',
  'cost-state',
  'atis-latch',
  'call-started',
  'tools-used',
  'data-flow-records',
  'data-flow-incomplete',
  'derived-from',
  'relocated',
]

export const isConversationLine = (entry: Entry): boolean => {
  if (entry['type'] !== 'attachment') return KEPT_LINES.includes(entry['type'])

  const { attachment } = entry

  return isRecord(attachment) && KEPT_ATTACHMENTS.includes(attachment['type'])
}

const SKILL_BODY = /^Base directory for this skill: (.+)$/m
const HOOK_SAID = /^Stop hook feedback:/

/** Служебные строки хода, которые CLI пишет от себя: картинка, уже загруженный скилл. */
const OWN_COMPANION = /^(\[Image|Skill \/|<local-command|<task-notification)/

const SKILL_GONE = '[The text of a command or skill outside this project harness was removed here.]'
const HOOK_GONE = '[A message of a hook was removed here.]'

const isInside = (folder: string, path: string): boolean => {
  const way = relative(folder, path)

  return way === '' || (!way.startsWith('..') && !isAbsolute(way))
}

/**
 * Чем заменить служебную строку: тело скилла не из allowed и слова хука модели больше не нужны, а
 * сама строка остаётся - на ней держится очередь сообщений. null - оставить как есть.
 */
const replacementOf = (entry: Entry, text: string, allowed: readonly string[]): string | null => {
  if (HOOK_SAID.test(text) || entry['hookFeedback'] !== undefined) return HOOK_GONE

  const skill = SKILL_BODY.exec(text)?.[1]?.trim()

  if (skill) return allowed.some((folder) => isInside(folder, skill)) ? null : SKILL_GONE

  // Тело команды приходит без адреса: чья она, уже не узнать.
  return entry['turnCompanion'] === true && !OWN_COMPANION.test(text) ? SKILL_GONE : null
}

/** Служебная строка человека (isMeta) без чужих текстов; allowed - папки харнеса проекта. */
export const withoutForeignText =
  (allowed: readonly string[]) =>
  (entry: Entry): Entry => {
    const { message } = entry

    if (entry['type'] !== 'user' || entry['isMeta'] !== true || !isRecord(message)) return entry

    const { content } = message
    const cleaned = (text: string) => replacementOf(entry, text, allowed) ?? text

    if (typeof content === 'string') {
      return { ...entry, message: { ...message, content: cleaned(content) } }
    }

    if (!Array.isArray(content)) return entry

    return {
      ...entry,
      message: {
        ...message,
        content: content.map((block: unknown) =>
          isRecord(block) && block['type'] === 'text' && typeof block['text'] === 'string'
            ? { ...block, text: cleaned(block['text']) }
            : block,
        ),
      },
    }
  }
