import { isRecord } from '@shared/records'

type Entry = Record<string, unknown>

/**
 * Строки переписки Claude Code, которые ездят между компьютерами. Прочее - вложения со снимками
 * промпта, входы и запросы к API - говорит о том, у кого шёл ход: почта и номер его аккаунта.
 */
const KEPT: readonly unknown[] = [
  'user',
  'assistant',
  'system',
  'summary',
  'last-prompt',
  'ai-title',
  'custom-title',
]

/** Слова человека посреди хода CLI пишет вложением очереди, а не строкой `user`. */
const isQueuedWords = (entry: Entry): boolean => {
  const { attachment } = entry

  return (
    entry['type'] === 'attachment' &&
    isRecord(attachment) &&
    attachment['type'] === 'queued_command' &&
    attachment['commandMode'] === 'prompt'
  )
}

/** Строка самого разговора: слова, ответы, имена - то, что едет на другой компьютер. */
const isConversation = (entry: Entry): boolean =>
  KEPT.includes(entry['type']) || isQueuedWords(entry)

const LINKS = ['parentUuid', 'logicalParentUuid', 'leafUuid'] as const

/**
 * Сито переписки. Строки связаны ссылками на предыдущую, и по ним CLI поднимает разговор: на месте
 * выброшенной ссылка идёт к ближайшей оставшейся, иначе разговор оборвался бы на ней.
 */
export class TranscriptSieve {
  private readonly dropped = new Map<string, string | null>()

  constructor(
    private readonly change: (entry: Entry) => Entry = (entry) => entry,
    private readonly keeps: (entry: Entry) => boolean = isConversation,
  ) {}

  /** Оставшаяся строка вместо этой; до самого начала ничего не осталось - null. */
  kept(uuid: string): string | null {
    let at: string | null = uuid

    while (at !== null && this.dropped.has(at)) at = this.dropped.get(at) ?? null

    return at
  }

  pass = (line: string): string | null => {
    const entry = parse(line)

    if (!entry) return null

    if (!this.keeps(entry)) {
      const { uuid, parentUuid } = entry

      if (typeof uuid === 'string') {
        this.dropped.set(uuid, typeof parentUuid === 'string' ? parentUuid : null)
      }

      return null
    }

    const links = LINKS.flatMap((name) => {
      const target = entry[name]

      return typeof target === 'string' ? [[name, this.kept(target)] as const] : []
    })

    return JSON.stringify(this.change({ ...entry, ...Object.fromEntries(links) }))
  }
}

const parse = (line: string): Entry | null => {
  try {
    const value: unknown = JSON.parse(line)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}
