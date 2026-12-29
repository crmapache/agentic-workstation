import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'

import { isRecord } from '@shared/records'

import { eachLine } from '../journal-lines'
import { TranscriptSieve } from '../host/transcript-sieve'
import { SLUG_MAX_CHARS } from '../../claude/history/history.constants'
import { claudeHome, projectSlug, transcriptDirs } from '../../claude/history/transcript-paths'
import type { JournalBook } from './journal-book'
import type { OpenAgent } from './journal-courier'
import { bringJournal } from './journal-courier'
import { JournalKeeper } from './journal-keeper'
import { withNativeNames } from './native-names'

/**
 * Папка переписок проекта: где уже лежат обычные чаты. Длинное имя CLI обрезает и дописывает свой
 * хеш; такой папки ещё нет - своя, с тем же началом: по нему её и ищут.
 */
const folderOf = async (projectPath: string): Promise<string> => {
  const [dir] = await transcriptDirs(projectPath)

  return (
    dir ??
    join(
      await claudeHome(),
      'projects',
      `${projectSlug(projectPath).slice(0, SLUG_MAX_CHARS)}-shared`,
    )
  )
}

/** Строка хозяина для своего файла: только этой сессии, имена инструментов - родные. */
const ownLine = (sieve: TranscriptSieve, sessionId: string, line: string): string[] => {
  const kept = sieve.pass(line)
  const entry: unknown = kept === null ? null : JSON.parse(kept)

  if (!isRecord(entry)) return []
  if (entry['sessionId'] !== undefined && entry['sessionId'] !== sessionId) return []

  return [`${JSON.stringify(withNativeNames(entry))}\n`]
}

export type ClaudeJournalInput = {
  openAgent: OpenAgent
  book: JournalBook
  key: string
  projectPath: string
  sessionId: string
  /** Файл переписки, если разговор уже шёл. */
  file: string | null
}

/** Переписка разговора на чужом аккаунте: отвезти хозяину и складывать его строки к себе. */
export const guestJournal = async (input: ClaudeJournalInput) => {
  const { openAgent, book, key, projectPath, sessionId } = input
  const folder = input.file ? dirname(input.file) : await folderOf(projectPath)
  const keeper = new JournalKeeper(book, key)
  const sieves = new Map<string, TranscriptSieve>()
  const fileOf = (session: string) => join(folder, `${session}.jsonl`)

  return {
    /** Хозяин знает разговор целиком; ответ - откуда ждать новых строк. */
    bring: (session = sessionId): Promise<number> =>
      bringJournal({
        openAgent,
        book,
        key,
        session,
        file: fileOf(session),
        request: { sessionId: session, guestDir: projectPath },
      }),
    /** Строка, по которую ответвить разговор: выброшенных у хозяина нет. */
    anchor: async (session: string, at: string): Promise<string> => {
      const sieve = new TranscriptSieve()

      await eachLine(fileOf(session), sieve.pass)

      return sieve.kept(at) ?? at
    },
    isTaken: (session: string): boolean => existsSync(fileOf(session)),
    keep: (session: string, text: string, to: number): void => {
      const sieve = sieves.get(session) ?? new TranscriptSieve()

      sieves.set(session, sieve)
      keeper.keep({
        session,
        file: fileOf(session),
        text: text
          .split('\n')
          .flatMap((line) => ownLine(sieve, session, line))
          .join(''),
        host: to,
      })
    },
    done: (): Promise<void> => keeper.done(),
  }
}
