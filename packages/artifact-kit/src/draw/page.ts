import type { ArtifactDoc } from '../schema/document.ts'
import type { Kind, Palette } from '../schema/plain.ts'
import type { Block, BlockOf } from '../schema/registry.ts'
import { kindName } from '../words/content.ts'
import { drawBlock, drawBlocks } from './blocks.ts'
import { createDraw } from './context.ts'
import type { Draw } from './context.ts'
import { cap, esc, each, icon } from './html.ts'
import type { IconName } from './icon-names.ts'
import { group } from './live.ts'

/** Что о странице знает не содержание, а хозяин: IDE или сервер. */
export interface PageInfo {
  palette: Palette
  project?: string | undefined
  /** День последней версии, `2026-12-23`. */
  day: string
}

const SIGNS: Record<Kind, IconName> = {
  report: 'chart-column',
  plan: 'list-checks',
  explainer: 'lightbulb',
  article: 'book-open',
  notes: 'sticky-note',
  design: 'palette',
  trip: 'map-pin',
  reference: 'layout-grid',
}

type Section = BlockOf<'section'>
const idOf = (section: Section, index: number) => section.id ?? `part-${index + 1}`

/**
 * Ширина плиток, при которой в рядах нет дыр: половина без пары и широкая без узкой соседки
 * становятся полными. Агент про сетку не думает, а белый провал справа виден сразу.
 */
export const fitSpans = (blocks: readonly Block[]): string[] => {
  const spans = blocks.map((block) => (block.type === 'section' ? (block.span ?? 'full') : 'full'))
  const mates: Record<string, string> = { half: 'half', main: 'side', side: 'main' }
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i] ?? 'full'
    if (span === 'full') continue
    if (spans[i + 1] === mates[span]) i++
    else spans[i] = 'full'
  }

  return spans
}

const cover = (doc: ArtifactDoc, info: PageInfo, d: Draw) => {
  const kind = doc.kind ?? 'report'
  const words = kind === 'article' ? wordsIn(doc.blocks) : 0
  const minutes = words > 260 ? Math.max(2, Math.round(words / 210)) : 0
  const project = info.project
    ? `<span data-align-ignore="имя проекта строчными стоит на одной базовой линии с датой рядом">${icon('folder', 16)}<span class="cap">${esc(info.project)}</span></span>`
    : ''
  const time = minutes
    ? `<span>${icon('clock', 16)}${cap(d.w.minRead.replace('{n}', String(minutes)))}</span>`
    : ''
  const day = new Intl.DateTimeFormat(d.lang, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${info.day}T12:00:00Z`),
  )

  return `<header class="cover"><div class="plate"><span class="kind">${icon(SIGNS[kind], 16)}${cap(kindName(kind, d.lang))}</span><h1>${d.text(doc.title)}</h1>${doc.lead ? `<p class="lead">${d.text(doc.lead)}</p>` : ''}<p class="byline">${project}<span>${icon('calendar', 16)}${cap(day)}</span>${time}</p></div></header>`
}

/** Слова всех строк содержания: по ним считается время чтения. */
const wordsIn = (value: unknown): number => {
  if (typeof value === 'string') return value.split(/\s+/).length
  if (Array.isArray(value)) return value.reduce<number>((sum, one) => sum + wordsIn(one), 0)
  if (typeof value === 'object' && value !== null) return wordsIn(Object.values(value))

  return 0
}

/** Плитки: разделы сеткой, группы - заголовками между ними, трём группам положено меню. */
const tiles = (blocks: readonly Block[], d: Draw) => {
  const spans = fitSpans(blocks)
  const groups = blocks.flatMap((block, i) =>
    block.type === 'group' ? [{ id: `group-${i + 1}`, title: block.title }] : [],
  )
  const menu =
    groups.length > 2
      ? `<nav class="jump" aria-label="${esc(d.w.contents)}"><div><i></i>${each(groups, ({ id, title }) => `<a href="#${id}">${cap(title)}</a>`)}</div></nav>`
      : ''
  const body = each(blocks, (block, i) => {
    if (block.type === 'group') return group(block, d, `group-${i + 1}`)
    if (block.type === 'section') {
      return `<section id="${esc(idOf(block, i))}" data-span="${spans[i] ?? 'full'}"><h2>${d.text(block.title)}</h2><div class="body">${drawBlocks(block.blocks, d)}</div></section>`
    }
    // Текст между плитками стоит на белом и своей рамки не имеет.
    if (block.type === 'text' || block.type === 'notes') {
      return `<div class="between">${drawBlock(block, d)}</div>`
    }

    return drawBlock(block, d)
  })

  return `<main>${menu}${body}</main>`
}

/** Статья: колонка для чтения и содержание сбоку, которое следит за тем, что на экране. */
const article = (blocks: readonly Block[], d: Draw) => {
  const parts = blocks.flatMap((block, i) =>
    block.type === 'section' ? [{ id: idOf(block, i), title: block.title }] : [],
  )
  const contents =
    parts.length > 2
      ? `<nav class="contents" aria-label="${esc(d.w.contents)}"><b>${icon('list', 16)}${cap(d.w.contents)}</b><ol>${each(parts, ({ id, title }) => `<li><a href="#${esc(id)}">${d.text(title)}</a></li>`)}</ol></nav>`
      : ''
  const body = each(blocks, (block, i) => {
    if (block.type === 'group')
      return `<h2 id="group-${i + 1}">${d.text(block.title)}</h2>${block.text ? `<p>${d.text(block.text)}</p>` : ''}`
    if (block.type !== 'section') return drawBlock(block, d)

    return `<h2 id="${esc(idOf(block, i))}">${d.text(block.title)}</h2>${drawBlocks(block.blocks, d)}`
  })

  return `<main><div class="reading${contents ? '' : ' is-alone'}">${contents}<article class="prose">${body}</article></div></main>`
}

/** Вся страница: шапка, содержание, подвал. Слова подвала ставит страница - на языке гостя. */
export const drawPage = (doc: ArtifactDoc, info: PageInfo, urlOf: (src: string) => string) => {
  const d = createDraw(doc, urlOf)
  const body = doc.kind === 'article' ? article(doc.blocks, d) : tiles(doc.blocks, d)

  return `<article class="doc">${cover(doc, info, d)}${body}<footer class="page-foot"><p>${doc.foot ? d.text(doc.foot) : ''}</p><p class="made"></p></footer></article>`
}

/** Обложка для полки: та же шапка и первые плитки, без поведения и файлов. */
export const drawCover = (doc: ArtifactDoc, info: PageInfo) => {
  const d = createDraw(doc, () => '')
  const body = doc.kind === 'article' ? article(doc.blocks, d) : tiles(doc.blocks, d)

  return `<article class="doc">${cover(doc, info, d)}${body}</article>`
}
