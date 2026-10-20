import type { FeedbackLeft, FeedbackPickNote, FeedbackAttachment } from '@shared/claude-feedback'
import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_FILE_BYTES,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

/** Выбранный файл, каким его знает главный процесс: окну уходит всё, кроме пути. */
export type PickedFile = FeedbackAttachment & { path: string }

/** Файл из диалога: путь, имя и размер с диска; bytes null - не обычный файл или не читается. */
export type PickCandidate = { path: string; name: string; bytes: number | null }

/** Свежий размер выбранного файла перед отправкой; null - файла больше нет. */
export type SendCandidate = { file: PickedFile; bytes: number | null }

const totalOf = (files: readonly PickedFile[]) => files.reduce((sum, file) => sum + file.bytes, 0)

/**
 * Что из выбранного в диалоге встаёт в список, и что сказать об остальном. Отказ - по
 * файлу, а не за весь выбор: из пяти файлов, где один огромный, встают четыре. Записка
 * говорит, сколько и почему не встало, а не какие: список на экране и так показывает,
 * что вошло.
 */
export const admitPicked = (
  picked: readonly PickedFile[],
  candidates: readonly PickCandidate[],
  nextId: () => string,
): { picked: PickedFile[]; note: FeedbackPickNote | null } => {
  const next = [...picked]
  const note: FeedbackPickNote = { tooBig: 0, noRoom: 0, unreadable: 0, already: 0 }

  for (const { path, name, bytes } of candidates) {
    if (bytes === null) note.unreadable += 1
    else if (next.some((file) => file.path === path)) note.already += 1
    else if (bytes > FEEDBACK_MAX_FILE_BYTES) note.tooBig += 1
    else if (next.length >= FEEDBACK_MAX_FILES || totalOf(next) + bytes > FEEDBACK_MAX_TOTAL_BYTES)
      note.noRoom += 1
    else next.push({ id: nextId(), name: name || 'file', bytes, path })
  }

  const isQuiet = Object.values(note).every((count) => count === 0)

  return { picked: next, note: isQuiet ? null : note }
}

/**
 * Что уезжает на самом деле, а что остаётся - названным, а не выброшенным молча. Размеры
 * читаются заново: ради журнала, в который пишут прямо сейчас, этот экран и строился, и
 * именно он к нажатию Send успевает перерасти потолок. «Отправлено, спасибо» над письмом,
 * где тихо не хватает главного вложения, - худшее, что этот экран мог бы сказать.
 */
export const fitForSending = (
  candidates: readonly SendCandidate[],
): { going: PickedFile[]; left: FeedbackLeft[] } => {
  const going: PickedFile[] = []
  const left: FeedbackLeft[] = []
  let running = 0

  for (const { file, bytes } of candidates) {
    if (bytes === null) left.push({ name: file.name, reason: 'gone' })
    else if (bytes > FEEDBACK_MAX_FILE_BYTES) left.push({ name: file.name, reason: 'grew' })
    else if (running + bytes > FEEDBACK_MAX_TOTAL_BYTES)
      left.push({ name: file.name, reason: 'noRoom' })
    else {
      running += bytes
      going.push({ ...file, bytes })
    }
  }

  return { going, left }
}
