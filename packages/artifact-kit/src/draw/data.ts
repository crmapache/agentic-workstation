import type { Cell } from '../schema/fields.ts'
import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { pc, cap, esc, chip, each, icon, badge } from './html.ts'
import { spark } from './numbers.ts'
import { avatar, badgeOf } from './text.ts'

/** Таблицы и списки: факты, люди, варианты, оценки. */
const yes = (d: Draw) =>
  `<span class="yes" role="img" aria-label="${esc(d.w.yes)}">${icon('check', 14)}</span>`
const no = (d: Draw) =>
  `<span class="no" role="img" aria-label="${esc(d.w.no)}">${icon('minus', 14)}</span>`

/** Число со шкалой прямо в ячейке таблицы. */
const meter = (d: Draw, value: number, unit = '%') =>
  `<span class="meter"><i style="--v:${pc(value)}"></i>${cap(`${d.num(value)}${unit}`)}</span>`

/** Обёртка держит слова ячейки вместе, когда строка таблицы становится карточкой. */
const cellOf = (d: Draw, value: Cell) => `<span class="cell">${cellText(d, value)}</span>`

const cellText = (d: Draw, value: Cell): string => {
  if (typeof value === 'number') return d.num(value)
  if (typeof value === 'boolean') return value ? yes(d) : no(d)
  if (typeof value === 'string') return d.text(value)
  if ('badge' in value) return badge(value.badge, value.tone)
  if ('meter' in value) return meter(d, value.meter, value.unit)

  return spark(d, value.trend)
}

/** По чему сортировать: число и шкала - числом, искра - последней точкой, остальное - текстом. */
const keyOf = (value: Cell): string => {
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'object') return ''
  if ('meter' in value) return String(value.meter)

  return 'trend' in value ? String(value.trend.at(-1) ?? '') : ''
}

const CELLS = 'data-align-ignore="ячейки строки стоят на одной базовой линии первой строки текста"'

/** Имя столбца у каждой ячейки: на узкой странице строка становится карточкой, а шапка уходит. */
const nameOf = (name = '') => (name ? ` data-name="${esc(name.replace(/[*=`]/g, ''))}"` : '')

/** Третья ячейка короткая (метка, срок): на карточке она встаёт справа от названия. */
const isShort = (value: Cell | undefined) =>
  typeof value === 'object' ? !('trend' in value) : String(value ?? '').length <= 14

export const table = (block: BlockOf<'table'>, d: Draw) => {
  const { head, rows, total, sort, filter } = block
  const isNumber = head.map((_, i) => {
    const filled = rows.map((row) => row[i]).filter((value) => value !== '')

    return filled.length > 0 && filled.every((value) => typeof value === 'number')
  })
  const num = (i: number) => (isNumber[i] ? ' class="num"' : '')
  const cells = (row: readonly Cell[]) =>
    each(row, (value, i) => {
      const key = sort ? keyOf(value) : ''

      return `<td${num(i)}${nameOf(head[i])}${key ? ` data-sort="${esc(key)}"` : ''}>${cellOf(d, value)}</td>`
    })
  const names = each(head, (name, i) => {
    const text = d.text(name)

    return `<th${num(i)}>${sort && name ? `<button type="button">${text}${icon('arrow-up-down', 13)}</button>` : text}</th>`
  })
  const isBrief =
    !sort && head.length === 3 && !isNumber.some(Boolean) && rows.every((row) => isShort(row[2]))
  const search = filter
    ? `<label class="filter">${icon('search', 18)}<input type="search" placeholder="${esc(filter)}" aria-label="${esc(filter)}"></label>`
    : ''
  const nothing = filter
    ? `<div class="fold filter-empty"><div><p>${esc(d.w.nothing)}</p></div></div>`
    : ''
  const body = `<div class="table-wrap" ${CELLS}><table class="${sort ? 'is-sortable' : ''}${isBrief ? ' is-brief' : ''}">${block.caption ? `<caption>${d.text(block.caption)}</caption>` : ''}<thead><tr>${names}</tr></thead><tbody>${each(rows, (row) => `<tr>${cells(row)}</tr>`)}</tbody>${total ? `<tfoot><tr>${cells(total)}</tr></tfoot>` : ''}</table>${nothing}</div>`

  return filter ? `<div class="has-filter">${search}${body}</div>` : body
}

/** Кто что умеет: строки - свойства, столбцы - варианты, лучший столбец подсвечен. */
export const features = (block: BlockOf<'features'>, d: Draw) => {
  const best = (i: number) => (i === block.best ? ' class="is-best"' : '')
  const head = each(block.head, (name, i) => `<th${best(i)}>${esc(name)}</th>`)
  const rows = each(
    block.rows,
    (row) =>
      `<tr><td>${d.text(row.name)}</td>${each(row.cells, (cell, i) => `<td${best(i)}${nameOf(block.head[i])}>${cellOf(d, cell)}</td>`)}</tr>`,
  )

  return `<div class="table-wrap" ${CELLS}><table class="features"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
}

export const facts = (block: BlockOf<'facts'>, d: Draw) => {
  const count = block.items.length
  const cols = count % 4 === 0 ? 4 : count % 3 === 0 || count > 4 ? 3 : count

  return `<dl class="facts" data-cols="${cols}">${each(
    block.items,
    (item) =>
      `<div>${item.icon ? icon(item.icon, 18) : ''}<dt>${cap(item.name)}</dt><dd>${item.tone ? badge(item.value, item.tone) : d.text(item.value)}</dd></div>`,
  )}</dl>`
}

export const people = (block: BlockOf<'people'>) =>
  `<ul class="people" data-align-ignore="знак стоит по середине двух строк, а не у первой">${each(
    block.items,
    (item) =>
      `<li>${avatar(item.name)}<div><b>${esc(item.name)}</b><span>${esc(item.role)}</span></div>${item.badge ? badgeOf(item.badge) : ''}</li>`,
  )}</ul>`

export const rating = (block: BlockOf<'rating'>, d: Draw) => {
  const of = block.of ?? 5
  const marks = (value: number) =>
    each(
      Array.from({ length: of }, (_, i) => i),
      (i) => `<u style="--on:${pc(Math.max(0, Math.min(1, value - i)) * 100)};--i:${i}"></u>`,
    )

  return `<ul class="rating" data-align-ignore="в узкой плитке отметки стоят под именем">${each(
    block.items,
    ({ label, value }) =>
      `<li><span class="line">${esc(label)}</span><i role="img" aria-label="${d.num(value)} / ${of}">${marks(value)}</i><b class="line">${d.num(value)}</b></li>`,
  )}</ul>`
}

/** Список с числом справа: что чаще, что реже. */
export const ranks = (block: BlockOf<'ranks'>, d: Draw) => {
  const max = Math.max(...block.items.map((item) => item.value)) || 1

  return `<ul class="ranks" data-align-ignore="под именем есть вторая строка и полоса">${each(
    block.items,
    ({ label, value, note }) =>
      `<li><div><b>${d.text(label)}</b><span>${d.num(value)}</span></div>${note ? `<p>${d.text(note)}</p>` : ''}<i style="--v:${pc((value / max) * 100)}"></i></li>`,
  )}</ul>`
}

export const proscons = (block: BlockOf<'proscons'>, d: Draw) => {
  const list = (items: readonly string[]) =>
    `<ul>${each(items, (item) => `<li>${d.text(item)}</li>`)}</ul>`

  return `<div class="proscons"><div data-tone="good"><b>${icon('thumbs-up', 18)}${cap(d.w.pros)}</b>${list(block.pros)}</div><div data-tone="bad"><b>${icon('thumbs-down', 18)}${cap(d.w.cons)}</b>${list(block.cons)}</div></div>`
}

const points = (d: Draw, items: readonly string[], size: number) =>
  `<ul>${each(items, (item) => `<li><i>${icon('check', size)}</i><span>${d.text(item)}</span></li>`)}</ul>`

export const options = (block: BlockOf<'options'>, d: Draw) =>
  `<div class="compare">${each(
    block.items,
    (item) =>
      `<div class="option" data-tone="${esc(item.tone ?? 'plain')}"><header>${item.icon ? chip(item.icon, item.tone) : ''}<h3>${d.text(item.title)}</h3>${item.tag ? badge(item.tag, item.tone) : ''}</header>${points(d, item.points, 14)}</div>`,
  )}</div>`

export const plans = (block: BlockOf<'plans'>, d: Draw) =>
  `<div class="plans">${each(block.items, (item) => {
    const action = item.action
      ? `<a class="button${item.best ? ' is-main' : ''}" href="${esc(item.action.link)}" target="_blank" rel="noreferrer nofollow">${cap(item.action.text)}</a>`
      : ''

    return `<div class="plan${item.best ? ' is-best' : ''}"><header><b>${esc(item.name)}</b>${item.best ? badge(item.best, 'own') : ''}</header><p class="price" style="--len:${item.price.length}"><span>${esc(item.price)}</span>${item.per ? `<small>${esc(item.per)}</small>` : ''}</p><p>${d.text(item.text)}</p>${points(d, item.points, 13)}${action}</div>`
  })}</div>`
