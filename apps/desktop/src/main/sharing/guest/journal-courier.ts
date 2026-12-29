import { stat, readFile } from 'node:fs/promises'

import type { GuestPorts } from '../sharing-service'
import type { Channel } from '../wire/channels'
import { wordsOf } from './channel-lines'
import type { JournalBook } from './journal-book'
import { SharedAwayError } from './shared-away'

/** Журнал длиннее не переезжает: связь держит в пути ограниченный объём. */
const JOURNAL_MAX_BYTES = 48 * 1024 * 1024

export type OpenAgent = (request: Record<string, unknown>, ports: GuestPorts) => Channel | null

/** Короткий вопрос хозяину о журнале: ответ - код закрытия канала. */
const ask = (
  openAgent: OpenAgent,
  request: Record<string, unknown>,
  body?: Buffer,
): Promise<number> =>
  new Promise((resolve, reject) => {
    const channel = openAgent(request, {})

    if (!channel) return reject(new SharedAwayError())

    channel.listen({
      onData: () => undefined,
      onClose: ({ code, reason }) => {
        if (code === null)
          reject(new Error(wordsOf(reason) || 'The shared account did not answer.'))
        else resolve(code)
      },
    })

    if (body) {
      channel.write(body)
      channel.end()
    }
  })

export type JournalTrip = {
  openAgent: OpenAgent
  book: JournalBook
  key: string
  session: string
  file: string
  /** Чем назвать журнал хозяину: сессия, папка проекта, имя файла. */
  request: Record<string, unknown>
}

/**
 * Разговор шёл и без этого хозяина - ему нужен журнал целиком; он его уже знает - только место, с
 * которого ждать новых строк. Ответ - это место, в байтах у хозяина.
 */
export const bringJournal = async (trip: JournalTrip): Promise<number> => {
  const { openAgent, book, key, session, file, request } = trip
  const known = await book.known(session, key, file)

  if (known !== null && (await ask(openAgent, { ...request, ask: 'has-journal', from: known }))) {
    return known
  }

  if ((await stat(file)).size > JOURNAL_MAX_BYTES) {
    throw new Error('This chat is too long to continue on a shared account. Start a new one.')
  }

  const size = await ask(openAgent, { ...request, ask: 'take-journal' }, await readFile(file))

  await book.note(session, key, file, size)

  return size
}
