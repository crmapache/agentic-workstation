import { SESSION } from '../claude-request'
import { JOURNAL_LINE, transcriptTail } from './claude-transcript'
import type { ExtraLines } from './host-process'
import type { JournalTail } from './journal-tail'

/** После этих строк в переписке есть что дослать; ждать конца хода - потерять его при отзыве. */
const WRITTEN: readonly unknown[] = ['assistant', 'user', 'result', 'conversation_reset']

type Part = { sessionId: string; from: number; tail: Promise<JournalTail> | null }

/** Переписка процесса Claude Code для гостя; `/clear` начинает новую сессию - и новый файл. */
export class ClaudeJournal implements ExtraLines {
  private parts: Part[]

  constructor(
    private readonly fileOf: (sessionId: string) => string,
    sessionId: string,
    from: number,
    private readonly translate: (text: string) => string,
  ) {
    this.parts = [{ sessionId, from, tail: null }]
  }

  after = (message: Record<string, unknown>): boolean => {
    const next = message['new_conversation_id']

    if (
      message['type'] === 'conversation_reset' &&
      typeof next === 'string' &&
      SESSION.test(next)
    ) {
      this.parts.push({ sessionId: next, from: 0, tail: null })
    }

    return WRITTEN.includes(message['type'])
  }

  lines = async (): Promise<object[]> => {
    const lines: object[] = []
    const { parts } = this

    for (const part of parts) {
      part.tail ??= transcriptTail(this.fileOf(part.sessionId), part.from, this.translate)

      for (const { text, to } of await (await part.tail).read()) {
        lines.push({ type: JOURNAL_LINE, session_id: part.sessionId, to, text })
      }
    }

    // Прежняя сессия дочитана: после /clear в неё уже не пишут.
    if (this.parts === parts) this.parts = parts.slice(-1)

    return lines
  }
}
