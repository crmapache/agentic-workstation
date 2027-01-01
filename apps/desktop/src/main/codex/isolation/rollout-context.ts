import { isRecord } from '@shared/records'

type Entry = Record<string, unknown>

/**
 * Что в журнале потока Codex говорит разговор, а что - харнес, с которым он шёл (ADR 0319). Codex
 * 0.180.0 пишет в журнал и сами указания (AGENTS.md, список скиллов, слова хуков, указания
 * разработчика), и «состояние мира» - что из этого модель уже знает, - и при продолжении шлёт всё
 * это как есть. Каждая часть сообщения подписана видом (`content_item_kinds`).
 */

/** Виды указаний, которые дал сам Codex или ход, а не харнес человека. Незнакомое - прочь. */
const KEPT_KINDS = new Set([
  'user.text',
  'user.image',
  'user.answered_question',
  'environments.environment_context',
  'environments.instructions',
  'exec.command_sessions',
  'permissions.instructions',
  'tools.deferred_namespaces',
  'tools.incremental_update',
  'tools.removed_definition',
  'model.base_instructions',
  'multi_agent.mode_instructions',
  'multi_agent.usage_hint',
  'multi_agent.subagent_notification',
  'multi_agent.inter_agent_message',
  'multi_agent.inter_agent_completion_message',
  'collaboration_mode.instructions',
  'generic.turn_aborted',
  'images.unavailable',
  'images.resize_notice',
  'shell.user_command',
  'compaction.prompt',
])

/** Указания в журналах прежних версий: вида у них нет, узнаются по началу. */
const OLD_CONTEXT =
  /^\s*(# AGENTS\.md instructions|<(user_instructions|skill|skills_instructions|hook))/

const GONE = '[omitted]'

const kindsOf = (item: Entry): readonly unknown[] => {
  const meta = item['internal_chat_message_metadata_passthrough']
  const kinds = isRecord(meta) ? meta['content_item_kinds'] : null

  return Array.isArray(kinds) ? kinds : []
}

/**
 * Часть сообщения - харнес? Без вида (или `unknown`): у разработчика - да, у человека - только
 * если это узнаваемые указания, его слова трогать нельзя.
 */
const isHarness = (role: unknown, kind: unknown, text: string): boolean => {
  if (typeof kind === 'string' && kind !== 'unknown') return !KEPT_KINDS.has(kind)

  return role === 'user' ? OLD_CONTEXT.test(text) : true
}

/** Сообщение без указаний харнеса; менять нечего - null. Длина текста не растёт. */
const cleanMessage = (item: Entry): Entry | null => {
  const { role, content } = item

  if (item['type'] !== 'message' || (role !== 'developer' && role !== 'user')) return null
  if (!Array.isArray(content)) return null

  const kinds = kindsOf(item)
  let isChanged = false
  const cleaned = content.map((part: unknown, index) => {
    if (!isRecord(part) || typeof part['text'] !== 'string') return part

    const { text } = part
    const gone = GONE.slice(0, text.length)

    if (text === gone || !isHarness(role, kinds[index], text)) return part

    isChanged = true

    return { ...part, text: gone }
  })

  return isChanged ? { ...item, content: cleaned } : null
}

/** «Состояние мира» пустым: Codex решит, что модель ещё ничего не знает, и расскажет заново. */
const EMPTY_WORLD = { full: true, state: {} }

const isEmptyWorld = (payload: Entry): boolean =>
  isRecord(payload['state']) && Object.keys(payload['state']).length === 0

/** История, которой сжатие заменило начало разговора, несёт и прежние указания. */
const cleanCompacted = (payload: Entry): Entry | null => {
  const history = payload['replacement_history']

  if (!Array.isArray(history)) return null

  let isChanged = false
  const cleaned = history.map((item: unknown) => {
    const clean = isRecord(item) ? cleanMessage(item) : null

    isChanged ||= clean !== null

    return clean ?? item
  })

  return isChanged ? { ...payload, replacement_history: cleaned } : null
}

/** Запись журнала без харнеса; трогать нечего - null. */
export const cleanRolloutEntry = (entry: unknown): Entry | null => {
  const payload = isRecord(entry) ? entry['payload'] : null

  if (!isRecord(entry) || !isRecord(payload)) return null

  const clean =
    entry['type'] === 'response_item'
      ? cleanMessage(payload)
      : entry['type'] === 'compacted'
        ? cleanCompacted(payload)
        : entry['type'] === 'world_state' && !isEmptyWorld(payload)
          ? EMPTY_WORLD
          : null

  return clean && { ...entry, payload: clean }
}

/** Поток, от чьего журнала этот ответвлён: Codex не копирует начало, а читает его там. */
export const baseThreadOf = (entry: unknown): string | null => {
  const payload = isRecord(entry) && entry['type'] === 'session_meta' ? entry['payload'] : null
  const base = isRecord(payload) ? payload['history_base'] : null
  const id = isRecord(base) ? base['thread_id'] : null

  return typeof id === 'string' ? id : null
}
