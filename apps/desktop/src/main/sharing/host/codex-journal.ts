import { join } from 'node:path'

import { isRecord } from '@shared/records'

import { THREAD_ID, CODEX_JOURNAL, isJournalName } from '../codex-journals'
import type { ExtraLines } from './host-process'
import type { JournalPlace } from './journal-desk'
import { JournalTail } from './journal-tail'

/** Чей аккаунт вёл поток: на другом Codex по этому полю отказался бы его продолжить. */
const OWNER_FIELDS = ['account_scoped', 'creator_account_id', 'creator_user_id']

/**
 * Строка журнала без хозяина: кто он - из шапки, его мысли зашифрованы его аккаунтом - другому не
 * открыть, и продолжать разговор они мешали бы.
 */
const withoutOwner = (line: string): string | null => {
  try {
    const entry: unknown = JSON.parse(line)
    const payload = isRecord(entry) && isRecord(entry['payload']) ? entry['payload'] : null

    if (!isRecord(entry) || !payload) return null
    if (entry['type'] === 'response_item' && payload['type'] === 'reasoning') return null
    if (entry['type'] !== 'session_meta') return line

    return JSON.stringify({
      ...entry,
      payload: Object.fromEntries(
        Object.entries(payload).filter(([name]) => !OWNER_FIELDS.includes(name)),
      ),
    })
  } catch {
    return null
  }
}

/** Журнал гостя - для Codex хозяина; translate - папки гостя папками хозяина. */
export const codexJournalPlace = (
  file: string,
  translate: (text: string) => string,
): JournalPlace => ({
  file,
  shape: (line) => {
    const kept = withoutOwner(line)

    return kept === null ? null : translate(kept)
  },
})

/** После этих строк в журнале есть что дослать. */
const WRITTEN: readonly unknown[] = ['item/completed', 'turn/completed', 'thread/name/updated']

type Part = { name: string; tail: JournalTail }

/** Журналы потоков процесса Codex для гостя: своего и подагентов. */
export class CodexJournal implements ExtraLines {
  private readonly parts = new Map<string, Part>()

  constructor(
    private readonly home: string,
    /** Поток, который гость продолжает, и место, докуда он его знает. */
    private readonly known: { threadId: string; from: number } | null,
    private readonly translate: (text: string) => string,
  ) {}

  after = (message: Record<string, unknown>): boolean => {
    for (const body of [message['result'], message['params']]) {
      if (isRecord(body) && isRecord(body['thread'])) this.note(body['thread'])
    }

    return WRITTEN.includes(message['method'])
  }

  lines = async (): Promise<object[]> => {
    const lines: object[] = []

    for (const [threadId, { name, tail }] of this.parts) {
      for (const { text, to } of await tail.read()) {
        lines.push({ method: CODEX_JOURNAL, params: { threadId, name, to, text } })
      }
    }

    return lines
  }

  private note({ id, path }: Record<string, unknown>) {
    if (typeof id !== 'string' || !THREAD_ID.test(id) || typeof path !== 'string') return
    if (this.parts.has(id)) return

    const name = path.slice(this.home.length + 1).replaceAll('\\', '/')

    if (!path.startsWith(this.home) || !isJournalName(name, id)) return

    const from = this.known?.threadId === id ? this.known.from : 0

    this.parts.set(id, {
      name,
      tail: new JournalTail(join(this.home, name), from, (line) => {
        const kept = withoutOwner(line)

        return kept === null ? null : this.translate(kept)
      }),
    })
  }
}
