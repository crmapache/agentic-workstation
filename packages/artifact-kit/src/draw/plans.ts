import type { Branch } from '../schema/link-blocks.ts'
import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { figure } from './figure.ts'
import { pc, px, cap, esc, tip, chip, each, icon, longest } from './html.ts'
import { avatar, badgeOf } from './text.ts'

/** Планы и связи: что за чем идёт и кто с кем говорит. */
export const steps = (block: BlockOf<'steps'>, d: Draw) =>
  `<ol class="steps">${each(block.items, (item) => `<li><b>${d.text(item.title)}</b><p>${d.text(item.text)}</p></li>`)}</ol>`

export const timeline = (block: BlockOf<'timeline'>, d: Draw) => {
  const times = block.items.map((item) => item.time)

  return `<ol class="timeline${longest(times) > 8 ? ' is-wordy' : ''}" style="--len:${Math.max(...times.map((time) => time.length))}">${each(
    block.items,
    (item) =>
      `<li><time>${cap(item.time)}</time><div><header><b class="line">${d.text(item.title)}</b>${item.badge ? badgeOf(item.badge) : ''}</header>${item.text ? `<p>${d.text(item.text)}</p>` : ''}</div></li>`,
  )}</ol>`
}

const DAY = 86_400_000
const dayNumber = (day: string) => Math.floor(new Date(`${day}T12:00:00Z`).getTime() / DAY)

/** Сроки на шкале недель: полоса - работа, ромб - веха, черта - сегодня. */
export const gantt = (block: BlockOf<'gantt'>, d: Draw) => {
  const first = dayNumber(block.from)
  const all = Math.max(1, dayNumber(block.to) - first)
  const at = (day: string) => Math.max(0, Math.min(100, ((dayNumber(day) - first) / all) * 100))
  // Подписей на шкале не больше девяти: длинный план меряется не неделями, а их пачками.
  const every = 7 * Math.max(1, Math.ceil(all / 7 / 9))
  const marks = Array.from({ length: Math.ceil(all / every) }, (_, i) => ({
    x: ((i * every) / all) * 100,
    name: d.day(new Date((first + i * every) * DAY).toISOString().slice(0, 10)),
  }))
  const today =
    block.today && block.today >= block.from && block.today <= block.to ? at(block.today) : null
  const rows = each(block.rows, (row, i) => {
    const { name, start = block.from, end = block.to, done = 0 } = row
    const mile = row.at
      ? `<b class="mile" style="left:${pc(at(row.at))}" ${tip(name, [['deep', d.w.milestone, d.day(row.at)]])}></b>`
      : ''
    const tips = [
      ['mid', d.w.dates, `${d.day(start)} - ${d.day(end)}`],
      ['rest', d.w.done, `${done}%`],
    ] as const
    const bar = row.at
      ? ''
      : `<i data-tone="${esc(row.tone ?? 'own')}" style="left:${pc(at(start))};width:${pc(Math.max(at(end) - at(start), 1))};--done:${pc(done)}" ${tip(name, tips)}></i>`

    return `<div class="gantt-row" style="--i:${i}"><span>${esc(name)}</span><div>${mile}${bar}</div></div>`
  })
  const head = each(marks, ({ x, name }) => `<span style="left:${pc(x)}">${esc(name)}</span>`)
  const grid = each(marks, ({ x }) => `<s style="--x:${px(x)}"></s>`)
  const now = today === null ? '' : `<u style="--x:${px(today)}"><em>${cap(d.w.today)}</em></u>`

  return figure(
    d,
    block,
    `<div class="gantt"><div class="gantt-head">${head}</div>${grid}${now}${rows}</div>`,
  )
}

export const board = (block: BlockOf<'board'>, d: Draw) =>
  `<div class="board" data-cols="${block.columns.length}">${each(
    block.columns,
    ({ title, cards }) =>
      `<div class="board-col"><header><b>${esc(title)}</b><span>${cards.length}</span></header>${each(
        cards,
        (card) => {
          const foot = `${card.badge ? badgeOf(card.badge) : ''}${card.who ? avatar(card.who) : ''}`

          return `<div class="card-item"><p>${d.text(card.title)}</p>${foot ? `<footer>${foot}</footer>` : ''}</div>`
        },
      )}</div>`,
  )}</div>`

/** Имена точек списком под рисунком: сами точки тогда с номерами. Показывает его runtime/fit-labels.ts. */
export const keyList = (items: readonly { name: string }[]) =>
  `<ol class="key-list">${each(items, ({ name }) => `<li><span>${esc(name)}</span></li>`)}</ol>`

/** Квадрат решений: где стоит каждое дело по двум меркам. */
export const matrix = (block: BlockOf<'matrix'>, d: Draw) => {
  const zones = each(block.zones, (zone) => `<div><span>${esc(zone)}</span></div>`)
  const items = each(
    block.items,
    ({ name, x, y, hot }, i) =>
      `<i class="${hot ? 'is-hot' : ''}" data-side="${x % 50 > 25 ? 'left' : 'right'}" style="--i:${i};left:${pc(x)};top:${pc(100 - y)}"><b>${i + 1}</b><em>${esc(name)}</em></i>`,
  )

  return figure(
    d,
    block,
    `<div class="matrix"><div class="matrix-field">${zones}${items}</div><p class="matrix-y"><span>${esc(block.y[1])}</span><span>${esc(block.y[0])}</span></p><p class="matrix-x"><span>${esc(block.x[0])}</span><span>${esc(block.x[1])}</span></p></div>${keyList(block.items)}`,
  )
}

/** Месяц: дела по дням. Неделя с воскресенья - как в календаре IDE. */
export const month = (block: BlockOf<'month'>, d: Draw) => {
  const [year = 2026, number = 1] = block.month.split('-').map(Number)
  const lead = new Date(Date.UTC(year, number - 1, 1)).getUTCDay()
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const cells = Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => i - lead + 1)
  const days = each(cells, (day) => {
    if (day < 1 || day > count) return '<div class="is-out"></div>'
    const events = each(
      block.events.filter((event) => event.day === day),
      (event) =>
        `<em data-tone="${esc(event.tone ?? 'own')}" title="${esc(event.text)}">${esc(event.text)}</em>`,
    )

    return `<div class="${day === block.today ? 'is-today' : ''}"><span>${day}</span>${events}</div>`
  })
  const list = each(
    [...block.events].sort((a, b) => a.day - b.day),
    (event) =>
      `<li data-tone="${esc(event.tone ?? 'own')}"><b>${event.day}</b>${esc(event.text)}</li>`,
  )

  return figure(
    d,
    block,
    `<div class="month" data-align-ignore="число стоит вверху дня, под ним дела">${each(d.weekdays(), (name) => `<b>${esc(name)}</b>`)}${days}</div><ul class="month-list" data-align-ignore="над списком черта и отступ от сетки">${list}</ul>`,
  )
}

const branch = (d: Draw, { name, text, via, tone, children = [] }: Branch): string =>
  `<li>${via ? `<em>${cap(via)}</em>` : ''}<div class="leaf"${tone ? ` data-tone="${esc(tone)}"` : ''}><b>${d.text(name)}</b>${text ? `<span>${d.text(text)}</span>` : ''}</div>${children.length ? `<ul>${each(children, (one) => branch(d, one))}</ul>` : ''}</li>`

/** Дерево: кто под кем или какой ответ куда ведёт (via - подпись на ветке). */
export const tree = (block: BlockOf<'tree'>, d: Draw) =>
  figure(d, block, `<ul class="tree">${branch(d, block.root)}</ul>`)

/** Кто кому что говорит, сверху вниз по времени. */
export const sequence = (block: BlockOf<'sequence'>, d: Draw) => {
  const { actors, messages } = block
  const x = (i: number) => ((i + 0.5) / actors.length) * 100
  const names = each(
    actors,
    (actor) =>
      `<div>${actor.icon ? icon(actor.icon, 18) : ''}<b class="line">${esc(actor.name)}</b></div>`,
  )
  const lines = each(actors, (_, i) => `<s style="left:${pc(x(i))}"></s>`)
  const talk = each(
    messages,
    ({ from, to, text, back }, i) =>
      `<p class="${back ? 'is-back' : ''} ${to < from ? 'is-left' : ''}" style="--i:${i};--a:${pc(x(Math.min(from, to)))};--w:${pc(Math.abs(x(to) - x(from)))}"><b>${esc(actors[from]?.name)}${icon('arrow-right', 14)}${esc(actors[to]?.name)}</b><span>${d.text(text)}</span></p>`,
  )

  return figure(
    d,
    block,
    `<div class="sequence" style="--n:${actors.length}"><div class="actors" data-align-ignore="на узком рисунке значок стоит над именем">${names}</div><div class="talk">${lines}${talk}</div></div>`,
  )
}

type Node = BlockOf<'diagram'>['path'][number]

/** Схема: общий путь, потом развилка на дорожки. */
export const diagram = (block: BlockOf<'diagram'>, d: Draw) => {
  const node = ({ name, text, icon: sign }: Node) =>
    `<div class="node">${sign ? chip(sign) : ''}<b>${d.text(name)}</b>${text ? `<span>${d.text(text)}</span>` : ''}</div>`
  const lanes = each(
    block.lanes ?? [],
    (lane) =>
      `<div class="lane" data-tone="${esc(lane.tone ?? 'plain')}" style="--n:${lane.nodes.length}"><span class="lane-name">${lane.icon ? icon(lane.icon, 16) : ''}${cap(lane.name)}</span>${each(lane.nodes, node)}</div>`,
  )

  return figure(
    d,
    block,
    `<div class="flow" data-align-ignore="стрелка стоит по середине карточки, а не подписи"><div class="flow-path" style="--n:${block.path.length}">${each(block.path, node)}</div>${lanes ? `<div class="flow-lanes" style="--n:${block.lanes?.length ?? 1}">${lanes}</div>` : ''}</div>`,
    '',
    true,
  )
}
