import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { rm, stat, mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { finished } from 'node:stream/promises'

import type { Channel } from '../wire/channels'
import { LineSplitter } from '../wire/line-splitter'

/** Журнал, который гость может принести с собой: столько же он отдаёт (guest/journal-courier.ts). */
const JOURNAL_MAX_BYTES = 48 * 1024 * 1024

export type JournalPlace = {
  file: string
  /** Строка гостя - такой, по какой агент продолжит разговор здесь; null - строка не нужна. */
  shape: (line: string) => string | null
}

const accept = (channel: Channel, { file, shape }: JournalPlace): void => {
  const draft = `${file}.${randomUUID()}.part`
  let size = 0
  let written = 0
  let failed = false
  const opening = mkdir(dirname(file), { recursive: true }).then(() =>
    createWriteStream(draft, { mode: 0o600 }),
  )
  const drop = () => {
    if (failed) return

    failed = true
    void opening
      .then((out) => out.destroy())
      .catch(() => undefined)
      .finally(() => rm(draft, { force: true }).catch(() => undefined))
  }

  opening.then(
    (out) => {
      const refuse = (reason: string) => {
        drop()
        channel.close({ reason, code: null })
      }
      // Строка за строкой прямо в файл: журнал целиком в памяти уронил бы IDE хозяина.
      const lines = new LineSplitter((line) => {
        const kept = shape(line)

        if (kept === null) return

        const bytes = Buffer.from(`${kept}\n`, 'utf8')

        written += bytes.length
        out.write(bytes)
      })

      out.on('error', () => refuse('failed'))
      channel.listen({
        onData: (bytes) => {
          size += bytes.length
          if (size > JOURNAL_MAX_BYTES) return refuse('too-big')

          try {
            lines.push(bytes)
          } catch {
            refuse('too-big')
          }
        },
        onEnd: () => {
          if (failed) return

          out.end()
          finished(out)
            .then(() => rename(draft, file))
            .then(
              () => channel.close({ reason: '', code: written }),
              (error: unknown) => {
                console.warn('[sharing] журнал гостя не записался', error)
                refuse('failed')
              },
            )
        },
        onClose: ({ code }) => {
          if (code === null) drop()
        },
      })
    },
    () => channel.close({ reason: 'failed', code: null }),
  )
}

/**
 * Вопросы гостя о журнале разговора, ответ - кодом закрытия (ADR 0309). `has-journal` - цел ли журнал
 * до места, где гость остановился: 1 или 0. `take-journal` - принять журнал гостя целиком поверх
 * прежнего; ответ - сколько байт легло: отсюда гость будет ждать новых строк.
 */
export const answerJournal = (
  channel: Channel,
  request: Record<string, unknown>,
  place: JournalPlace,
): void => {
  const { ask, from } = request

  if (ask === 'take-journal') return accept(channel, place)
  if (ask !== 'has-journal') return channel.close({ reason: 'protocol', code: null })

  stat(place.file).then(
    ({ size }) =>
      channel.close({ reason: '', code: typeof from === 'number' && size >= from ? 1 : 0 }),
    () => channel.close({ reason: '', code: 0 }),
  )
}
