import type { Conversation } from '@shared/claude'

import { PAGE_MESSAGES, OPENING_PAGE_MESSAGES } from '../../claude/history/history.constants'
import {
  readTranscriptTail,
  readTranscriptUpTo,
  readTranscriptLines,
} from '../../claude/history/transcript-files'
import type { TranscriptPage } from '../../claude/history/transcript-pages'
import { lastPage, pageAnchor, pageBefore } from '../../claude/history/transcript-pages'
import { findTranscript } from '../../claude/history/transcript-paths'
import { dropRewound } from '../../claude/history/transcript-rewinds'

/** Страница прошлого разговора для телефона: строки и uuid верхней, если выше есть ещё. */
export type ReplayPage = { lines: string[]; cursor: string | null }

/** Строка, которую редьюсер ленты ACC проигрывает: сообщения человека, модели и системные. */
const isFeedLine = (line: string) =>
  line.startsWith('{') &&
  (line.includes('"type":"user"') ||
    line.includes('"type":"assistant"') ||
    line.includes('"type":"system"'))

const pageOf = (page: TranscriptPage): ReplayPage => ({
  lines: page.lines.filter(isFeedLine),
  cursor: page.hasEarlier ? pageAnchor(page.lines) : null,
})

/** Откуда читать: свой транскрипт, у нерождённого форка - источник до точки форка. */
const sourceOf = async (
  meta: Conversation,
): Promise<{ own: string | null; source: string | null }> => {
  const own = await findTranscript(meta.projectPath, meta.sessionId)
  const source =
    !own && meta.fork ? await findTranscript(meta.projectPath, meta.fork.sourceSessionId) : null

  return { own, source }
}

/**
 * Конец прошлого разговора - то, чем телефон открывает вкладку, которую IDE подняла из
 * истории или после перезапуска: живого журнала у неё ещё нет. Те же 60 сообщений,
 * что открывают ленту в окне.
 */
export const openingPage = async (meta: Conversation): Promise<ReplayPage> => {
  const { own, source } = await sourceOf(meta)

  if (own) {
    const tail = await readTranscriptTail(own)

    return pageOf(lastPage(dropRewound(tail.lines), OPENING_PAGE_MESSAGES, tail.complete))
  }

  if (source && meta.fork) {
    return pageOf(
      lastPage(await readTranscriptUpTo(source, meta.fork.at), OPENING_PAGE_MESSAGES, true),
    )
  }

  return { lines: [], cursor: null }
}

/** Страница выше строки before («load earlier» на телефоне); без before - последняя. */
export const pageAbove = async (meta: Conversation, before: string | null): Promise<ReplayPage> => {
  const { own, source } = await sourceOf(meta)
  const lines = own
    ? await readTranscriptLines(own)
    : source && meta.fork
      ? await readTranscriptUpTo(source, meta.fork.at)
      : []
  const page =
    (before ? pageBefore(lines, before, PAGE_MESSAGES) : null) ??
    lastPage(lines, PAGE_MESSAGES, true)

  return pageOf(page)
}

/** Строки страницы как события: телефон кладёт их в редьюсер разобранными. */
export const parsedLines = (lines: readonly string[]): unknown[] =>
  lines.flatMap((line) => {
    try {
      return [JSON.parse(line) as unknown]
    } catch {
      return []
    }
  })
