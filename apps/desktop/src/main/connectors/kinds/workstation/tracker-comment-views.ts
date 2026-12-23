import type { TrackerDue } from '@shared/tracker'
import type { TrackerAuthor, TrackerChecks, TrackerComment } from '@shared/tracker-comments'
import { dueKey } from '@shared/tracker-repeat'

import type { TrackerPlace } from '../../../tracker/tracker-spaces'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { timeOf } from './workstation-args'

/**
 * Комментарии карточки для модели (ADR 0236, 0237): лог работы под исходной задачей и открытые
 * пункты - то, что ждёт проверки к своему сроку. Пустое не пишется, ключи - как аргументы
 * инструментов (due - «2026-12-18 12:00», как его принимает tracker_comment).
 */

/** Сколько обычных (не открытых) комментариев tracker_card отдаёт: последние, остальное - числом. */
export const RECENT_COMMENTS = 20

/**
 * Сколько tracker_card ждёт скачивания файлов лога за вызов: на слабом канале видео в 50 МБ
 * качается минутами, а модель ждёт карточку. Что не успело, качается дальше в фоне и придёт
 * следующим вызовом.
 */
const DOWNLOAD_WAIT_MS = 20_000

/** Путь файла, если он успел быть здесь к сроку; null - не успел (качается дальше) или не достать. */
const pathBy = (path: Promise<string | null>, deadline: number): Promise<string | null> =>
  Promise.race([
    path,
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), Math.max(0, deadline - Date.now())).unref(),
    ),
  ])

export const dueWords = (due: TrackerDue): string =>
  due.time ? `${due.date} ${due.time}` : due.date

/** Начало суток сегодня и «сейчас» ключом срока: просрочен - раньше этого. */
const nowKey = (now: Date): string => {
  const two = (value: number) => String(value).padStart(2, '0')
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`

  return dueKey({ date, time: `${two(now.getHours())}:${two(now.getMinutes())}` })
}

/**
 * Срок пункта прошёл: день без времени - когда кончился, со временем - когда настало время. Ключ
 * срока без времени - это его день, и «сегодня без времени» ещё не прошёл.
 */
export const isOverdue = (due: TrackerDue, now: Date = new Date()): boolean => {
  const key = nowKey(now)

  return due.time ? dueKey(due) <= key : dueKey(due) < key.slice(0, 10)
}

/** Кто написал: человек или провайдер ИИ и откуда он - как модель их и назовёт. */
const authorView = (author: TrackerAuthor) =>
  author.kind === 'person'
    ? 'person'
    : {
        provider: author.provider,
        ...(author.via && { via: `${author.via.kind}: ${author.via.title}` }),
      }

/** Пункты карточки коротко для доски модели: сколько открытых и ближайший срок, просрочен ли. */
export const checksView = (checks: TrackerChecks) =>
  checks.open > 0
    ? {
        checks: {
          open: checks.open,
          ...(checks.next && { next: dueWords(checks.next) }),
          ...(checks.next && isOverdue(checks.next) && { overdue: true }),
        },
      }
    : {}

/**
 * Комментарий для модели, с путями файлов на этом компьютере - картинку модель смотрит глазами
 * (Read), документ читает. Файлы не отсюда качаются из облака здесь же, пока не вышел срок
 * DOWNLOAD_WAIT_MS (не успевший - not_downloaded, придёт следующим вызовом); ещё не доехавший с
 * другого компьютера помечен pending.
 */
const commentView = async (
  ports: WorkstationPorts,
  place: TrackerPlace,
  comment: TrackerComment,
  deadline: number,
) => {
  const files = await Promise.all(
    comment.files.map(async (file) => {
      const path =
        file.state === 'pending' || file.state === 'erased'
          ? null
          : await pathBy(ports.tracker.localPath(place, file.id), deadline)

      return {
        name: file.name,
        type: file.type,
        size: file.size,
        ...(path
          ? { path }
          : file.state === 'erased'
            ? { deleted_for_good: true }
            : file.state === 'pending'
              ? { pending: true }
              : { not_downloaded: true }),
      }
    }),
  )

  return {
    id: comment.id,
    author: authorView(comment.author),
    at: timeOf(comment.createdAt),
    ...(comment.editedAt !== null && { edited: timeOf(comment.editedAt) }),
    ...(comment.status && { status: comment.status }),
    ...(comment.due && { due: dueWords(comment.due) }),
    ...(comment.status === 'open' && comment.due && isOverdue(comment.due) && { overdue: true }),
    ...(comment.text && { text: comment.text }),
    ...(files.length > 0 && { files }),
    ...(comment.resolution && {
      resolution: {
        by: authorView(comment.resolution.by),
        at: timeOf(comment.resolution.at),
        ...(comment.resolution.text && { text: comment.resolution.text }),
      },
    }),
  }
}

/**
 * Лог карточки для tracker_card: открытые пункты - всегда все и целиком (их проверяют), из
 * остальных - последние RECENT_COMMENTS по времени; сколько всего и сколько старых не показано.
 */
export const logView = async (
  ports: WorkstationPorts,
  place: TrackerPlace,
  comments: readonly TrackerComment[],
) => {
  const deadline = Date.now() + DOWNLOAD_WAIT_MS
  const open = comments.filter((one) => one.status === 'open')
  const rest = comments.filter((one) => one.status !== 'open')
  const recent = rest.slice(-RECENT_COMMENTS)
  const view = (one: TrackerComment) => commentView(ports, place, one, deadline)

  return {
    comment_total: comments.length,
    ...(open.length > 0 && { open_comments: await Promise.all(open.map(view)) }),
    ...(recent.length > 0 && { comments: await Promise.all(recent.map(view)) }),
    ...(rest.length > recent.length && { earlier_comments: rest.length - recent.length }),
  }
}
