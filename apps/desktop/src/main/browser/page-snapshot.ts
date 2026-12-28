import type { Page } from './page'
import { readSnapshot } from './page-frames'
import { pageHeader } from './page-read'
import { scrollLine } from './page-scroll-info'
import type { KeptSnapshot, SnapshotHeader } from './ref-book'
import { diffSnapshots } from './snapshot-diff'

/**
 * Снимок страницы для модели (ADR 0040, 0301): дерево доступности текстом со ссылками e12 (во
 * фреймах - f2e7). Дерево длинной страницы расширение прореживает и обрезает само (ax-prune в
 * расширении): модели нужно начало, а не десятки мегабайт через native messaging.
 *
 * У каждого снимка номер. Модель назвала номер того, который видит (since), - ответ говорит только,
 * что поменялось с него. Номер знает лишь тот, у кого в разговоре есть сам текст: субагент и модель
 * после сжатия истории его не назовут и получат снимок целиком.
 */

/** Разница длиннее такой доли полного текста - полный понятнее и стоит почти столько же. */
const WORTH = 0.6

/**
 * Страницу модель складывает из последнего полного снимка и всех разниц после него. Набралось разниц
 * на столько полных текстов - полный заново: дальше складывать дороже и легче ошибиться.
 */
const PATCHED_MAX = 1

const CUT = '\n… The snapshot is cut: scroll or use evaluate to read the rest of the page.'

const EMPTY = '(The page has no accessible content yet.)'

const headerOf = async (page: Page): Promise<SnapshotHeader> => {
  const info = await page.info()

  return { url: info?.url ?? '', title: info?.title ?? '', scroll: await scrollLine(page) }
}

/** Что в шапке стало другим: остальное модель знает по прошлому снимку. */
const headerChanges = (was: SnapshotHeader, now: SnapshotHeader): string[] => [
  ...(was.url === now.url ? [] : [`URL: ${now.url}`]),
  ...(was.title === now.title ? [] : [`Title: ${now.title}`]),
  ...(was.scroll === now.scroll || !now.scroll ? [] : [now.scroll]),
]

type Taken = { header: SnapshotHeader; full: string } & Pick<KeptSnapshot, 'entries' | 'truncated'>

/** Ответ разницей; она не короче полного текста - null. */
const changesSince = (page: Page, base: KeptSnapshot, now: Taken): string | null => {
  const { refs } = page.tab
  const moved = headerChanges(base.header, now.header)
  const diff = diffSnapshots(base, now)

  if (!diff) {
    return [
      `Nothing changed on the page since snapshot ${base.id}: it and its refs still hold.`,
      ...moved,
    ].join('\n')
  }

  const whole = now.full.length
  const patched = base.patched + diff.length

  if (diff.length > whole * WORTH || patched > whole * PATCHED_MAX) return null

  const { entries, truncated, header } = now
  const id = refs.keep({ entries, truncated, header, patched })

  return [
    `Snapshot ${id}: only what changed since snapshot ${base.id}; everything else and its refs are the same. "+" is new, "~" is changed (the line as it is now), "x" is gone. If you can't see snapshot ${base.id} above in this conversation, call snapshot without since.`,
    ...moved,
    '',
    `${diff}${truncated ? CUT : ''}`,
  ].join('\n')
}

/** Снимок вкладки; since - номер снимка, который модель видит. */
export const snapshot = async (page: Page, since?: number): Promise<string> => {
  const { refs } = page.tab
  const { text, entries, truncated } = await readSnapshot(page)
  const header = await headerOf(page)
  const now: Taken = { header, full: text, entries, truncated }
  const base = since === undefined ? undefined : refs.snapshot(since)
  const changes = base && changesSince(page, base, now)

  if (changes) return changes

  const id = refs.keep({ entries, truncated, header, patched: 0 })
  const why =
    since === undefined || base
      ? null
      : `Snapshot ${since} is of another page or too old to compare with: this one is complete.`

  return [
    await pageHeader(page),
    header.scroll || null,
    why,
    `Snapshot ${id}. To see only what changes later, call snapshot with since: ${id}.`,
    '',
    `${text || EMPTY}${truncated ? CUT : ''}`,
  ]
    .filter((line) => line !== null)
    .join('\n')
}
