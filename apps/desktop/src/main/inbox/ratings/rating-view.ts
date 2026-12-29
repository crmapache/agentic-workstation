import type { InboxItem, InboxRating } from '@shared/inbox'
import { levelOf } from '@shared/inbox'
import { localIso } from '@shared/local-time'
import { noticeFacts } from '@shared/notice-facts'
import type { NoticeProject } from '@shared/notice-facts'
import { NOTICE_DATA_NOTE } from '@shared/notice-link'
import { RATING_WORDS } from '@shared/notice-words'

import { originView } from '../inbox-view'
import type { RatingEntry } from './rating-book'

/** Какие оценки просит модель: page - сколько и с какой, новые первыми. */
export type RatingQuery = {
  rated: InboxRating | null
  projectPath: string
  handled: boolean
  offset: number
  limit: number
}

/** Суть в списке - началом: по ней видно, о чём уведомление, а оценок в ответе десятки. */
const TEXT_IN_LIST = 500

/** Чьё уведомление: задание - по id (имя меняют), остальное - по подписи; всё внутри проекта. */
const sourceKeyOf = ({ origin, projectPath }: InboxItem, from: string): string =>
  JSON.stringify([projectPath, origin.kind === 'task' ? origin.taskId : from])

/** Кто сколько каких прислал: чей шум, видно раньше, чем прочитаны сами уведомления. */
const sourcesOf = (
  entries: readonly RatingEntry[],
  projectOf: (item: InboxItem) => NoticeProject | null,
) => {
  const sources = new Map<
    string,
    { from: string; project?: string; taskId?: string; useful: number; notUseful: number }
  >()

  for (const { item } of entries) {
    const { from, project } = noticeFacts(item, projectOf(item))
    const key = sourceKeyOf(item, from)
    const source = sources.get(key) ?? {
      from,
      ...(project && { project }),
      ...(item.origin.kind === 'task' && { taskId: item.origin.taskId }),
      useful: 0,
      notUseful: 0,
    }

    source[item.rating === 'up' ? 'useful' : 'notUseful'] += 1
    sources.set(key, source)
  }

  return [...sources.values()].sort((left, right) => right.notUseful - left.notUseful)
}

const entryView = (
  { id, item, ratedAt, settled }: RatingEntry,
  projectOf: (item: InboxItem) => NoticeProject | null,
) => {
  const { kind, title, project, from, shownAt, buttons, text } = noticeFacts(item, projectOf(item))
  const origin = originView(item)

  return {
    id,
    rated: RATING_WORDS[item.rating],
    ratedAt: localIso(ratedAt),
    kind,
    level: levelOf(item),
    title,
    ...(project && { project }),
    from,
    ...(origin && { origin }),
    ...(item.key && { key: item.key }),
    shownAt,
    ...(buttons.length > 0 && { buttons: buttons.map((one) => one.label) }),
    text: text.length > TEXT_IN_LIST ? `${text.slice(0, TEXT_IN_LIST)}…` : text,
    ...(settled && { handled: { at: localIso(settled.at), how: settled.how } }),
  }
}

/**
 * Оценки для модели (list_ratings, ADR 0308): счёт по тем, кто присылает, и сами уведомления теми же
 * фактами, что get_notification, - слов кнопок run и reply там нет. Разобранные без просьбы не идут,
 * но их число названо: модель знает, что уведомления уже настраивали.
 */
export const ratingsView = (
  entries: readonly RatingEntry[],
  projectOf: (item: InboxItem) => NoticeProject | null,
  { rated, projectPath, handled, offset, limit }: RatingQuery,
) => {
  const asked = entries.filter(
    ({ item }) =>
      (!rated || item.rating === rated) && (!projectPath || item.projectPath === projectPath),
  )
  const shown = handled ? asked : asked.filter((one) => !one.settled)
  const page = shown.slice(offset, offset + limit)
  const left = shown.length - offset - page.length

  return {
    note: NOTICE_DATA_NOTE,
    total: shown.length,
    ...(!handled && { handledBefore: asked.length - shown.length }),
    sources: sourcesOf(shown, projectOf),
    ratings: page.map((entry) => entryView(entry, projectOf)),
    ...(left > 0 && { more: `${left} older: call again with offset ${offset + page.length}` }),
  }
}
