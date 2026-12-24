import { mercator } from '../map/mercator.ts'
import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { figure, smooth } from './figure.ts'
import type { Point } from './figure.ts'
import { pc, px, cap, esc, chip, each, icon, longest } from './html.ts'
import type { IconName } from './icon-names.ts'
import { keyList } from './plans.ts'

/** Картинки, звук, видео, карта и файлы. Адрес файла даёт хозяин страницы: IDE или сервер. */
const plain = (text: string) =>
  text.replace(/[*=`]|\[\^\d+\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

const img = (d: Draw, src: string, alt = '') => {
  const { url, info } = d.asset(src)
  const size = info?.width && info.height ? ` width="${info.width}" height="${info.height}"` : ''

  return `<img src="${esc(url)}" alt="${esc(alt)}"${size} loading="lazy" decoding="async" draggable="false">`
}

/** Пропорции рамки - от самой картинки: место занято сразу, и страница под ней не прыгает. */
const ratio = (d: Draw, src: string) => {
  const { info } = d.asset(src)

  return info?.width && info.height ? ` style="--ar:${px(info.width / info.height)}"` : ''
}

const picture = (
  d: Draw,
  { src, alt, caption }: { src: string; alt?: string | undefined; caption?: string | undefined },
) => {
  const words = plain(caption ?? alt ?? '')

  return `<figure class="picture"><button type="button" class="frame"${ratio(d, src)} data-zoom="${esc(words)}" aria-label="${esc(words ? `${d.w.openBig}: ${words}` : d.w.openBig)}">${img(d, src, alt ?? words)}<span class="tool">${icon('maximize-2', 16)}</span></button>${caption ? `<figcaption>${d.text(caption)}</figcaption>` : ''}</figure>`
}

export const image = (block: BlockOf<'image'>, d: Draw) => picture(d, block)

export const gallery = (block: BlockOf<'gallery'>, d: Draw) =>
  `<div class="gallery">${each(block.items, (item) => picture(d, item))}</div>`

/** Метки на картинке: номер на месте, пояснение рядом. Наведение связывает одно с другим. */
export const marks = (block: BlockOf<'marks'>, d: Draw) => {
  const pins = each(
    block.items,
    ({ x, y }, i) =>
      `<i style="left:${pc(x)};top:${pc(y)};--i:${i}" data-pin="${i}">${cap(String(i + 1))}</i>`,
  )
  const list = each(
    block.items,
    ({ title, text }, i) =>
      `<li data-pin="${i}"><i>${cap(String(i + 1))}</i><div><b>${d.text(title)}</b>${text ? `<p>${d.text(text)}</p>` : ''}</div></li>`,
  )

  return `<div class="pins"><div class="frame">${img(d, block.src, block.alt)}${pins}</div><ol>${list}</ol></div>`
}

/** Снимок в рамке: окно браузера или телефон. */
export const screen = (block: BlockOf<'screen'>, d: Draw) => {
  const bar =
    block.frame === 'phone'
      ? ''
      : `<header><i></i><i></i><i></i>${block.name ? `<span>${cap(block.name)}</span>` : '<span class="is-empty"></span>'}</header>`

  return `<div class="screen" data-kind="${esc(block.frame)}">${bar}<div>${img(d, block.src, block.alt ?? block.name)}</div></div>`
}

/** Было и стало на одной картинке: ползунок мышью, пальцем и стрелками. */
export const slider = (block: BlockOf<'slider'>, d: Draw) => {
  const { before, after } = d.w

  return `<figure class="picture"><div class="frame split-view" style="--at:50%${ratio(d, block.after).replace(' style="', ';').replace('"', '')}">${img(d, block.after, after)}<div class="split-old">${img(d, block.before, before)}</div><span class="split-tag">${esc(before)}</span><span class="split-tag is-after">${esc(after)}</span><input type="range" min="0" max="100" value="50" aria-label="${esc(`${before} / ${after}`)}"><i>${icon('chevrons-left-right', 18)}</i></div>${block.caption ? `<figcaption>${d.text(block.caption)}</figcaption>` : ''}</figure>`
}

export const video = (block: BlockOf<'video'>, d: Draw) => {
  const poster = block.poster ? ` poster="${esc(d.asset(block.poster).url)}"` : ''
  const play = esc(d.w.play)

  return `<figure class="picture"><div class="frame player"${ratio(d, block.src)} data-player><video src="${esc(d.asset(block.src).url)}"${poster} preload="metadata" playsinline></video><button type="button" class="player-big" data-play aria-label="${play}">${icon('play', 26)}</button><div class="player-bar"><button type="button" class="tool" data-play aria-label="${play}">${icon('play', 18)}</button><input type="range" min="0" max="1000" value="0" aria-label="${esc(d.w.position)}"><span data-time>0:00</span><button type="button" class="tool" data-full aria-label="${esc(d.w.full)}">${icon('maximize-2', 16)}</button></div></div>${block.caption ? `<figcaption>${d.text(block.caption)}</figcaption>` : ''}</figure>`
}

/** Столбиков в волне. Высоты ставит страница, когда прочтёт запись (player.ts). */
export const WAVE_BARS = 72

export const audio = (block: BlockOf<'audio'>, d: Draw) => {
  const bars = each(Array.from({ length: WAVE_BARS }), (_, i) => `<i style="--h:12%;--i:${i}"></i>`)

  return `<div class="sound" data-align-ignore="имя над волной, а кнопка и время - по середине обеих строк" data-player><button type="button" class="sound-play" data-play aria-label="${esc(d.w.play)}">${icon('play', 20)}</button><div><p><b>${d.text(block.title)}</b>${block.who ? `<span>${esc(block.who)}</span>` : ''}</p><div class="wave" data-wave role="slider" tabindex="0" aria-label="${esc(d.w.position)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${bars}</div></div><span data-time>0:00</span><audio src="${esc(d.asset(block.src).url)}" preload="metadata"></audio></div>`
}

/**
 * Карта: контур местности, точки и путь между ними. Контур IDE кладёт в страницу при сохранении,
 * поэтому чужие серверы не нужны. Нет контура - остаётся список мест.
 */
export const map = (block: BlockOf<'map'>, d: Draw) => {
  const frame = d.frame(block.points)
  if (!frame) {
    return figure(
      d,
      block,
      `<ul class="plain">${each(block.points, (point) => `<li>${esc(point.name)}</li>`)}</ul>`,
    )
  }
  const at = (point: { lat: number; lon: number }): Point => [
    frame.kx * point.lon + frame.bx,
    frame.ky * mercator(point.lat) + frame.by,
  ]
  const places = block.points.map((point) => ({ ...point, at: at(point) }))
  const line = block.route ? routeOf(places.map((place) => place.at)) : ''
  const names = each(places, ({ name, side, at: [x, y] }, i) => {
    const left = (x / frame.width) * 100

    return `<span class="place" data-side="${side ?? (left > 70 ? 'left' : 'right')}" style="--i:${i};left:${pc(left)};top:${pc((y / frame.height) * 100)}"><i>${cap(String(i + 1))}</i><b class="line">${esc(name)}</b></span>`
  })

  return figure(
    d,
    block,
    `<div class="map" style="--ratio:${frame.width / frame.height}"><svg viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${esc(places.map((place) => place.name).join(', '))}"><path class="land is-near" d="${esc(frame.near)}"/><path class="land" d="${esc(frame.land)}"/>${line ? `<path class="route" d="${line}"/>` : ''}</svg>${names}</div>${keyList(block.points)}`,
  )
}

/** Путь идёт в одну сторону - плавной линией, петляет - прямыми отрезками: кривая врала бы. */
const routeOf = (points: Point[]): string => {
  const isForward = points.every((point, i) => i === 0 || point[0] > (points[i - 1]?.[0] ?? 0))
  const isBack = points.every((point, i) => i === 0 || point[0] < (points[i - 1]?.[0] ?? 0))
  if (isForward) return smooth(points)
  if (isBack) return smooth([...points].reverse())

  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`
}

export const swatches = (block: BlockOf<'swatches'>, d: Draw) =>
  `<div class="swatches" style="--word:${longest(block.items.map((item) => item.name))}">${each(
    block.items,
    ({ name, color }) =>
      `<button type="button" data-copy-text="${esc(color)}" aria-label="${esc(`${d.w.copy} ${color}`)}"><i style="background:${esc(color)}"></i><b>${esc(name)}</b><span>${esc(color)}</span></button>`,
  )}</div>`

const siteOf = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, '')
  } catch {
    return href
  }
}

export const link = (block: BlockOf<'link'>, d: Draw) =>
  `<a class="link-card" href="${esc(block.link)}" target="_blank" rel="noreferrer nofollow"><div><b>${d.text(block.title)}</b>${block.text ? `<p>${d.text(block.text)}</p>` : ''}<span>${icon('globe', 15)}${cap(siteOf(block.link))}</span></div>${icon('arrow-up-right', 20)}</a>`

const signOf = (type: string): IconName => {
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('audio/')) return 'audio-lines'
  if (type.startsWith('video/')) return 'video'

  return /zip|tar|gzip|7z|rar/.test(type) ? 'archive' : 'file-text'
}

const sizeOf = (d: Draw, size: number) => {
  if (size < 1000) return `${size} B`
  if (size < 1_000_000) return `${d.num(size / 1000)} KB`

  return `${d.num(size / 1_000_000)} MB`
}

export const files = (block: BlockOf<'files'>, d: Draw) =>
  `<ul class="files" data-align-ignore="знак стоит по середине двух строк, а не у первой">${each(
    block.items,
    ({ src, name, note }) => {
      const { url, info } = d.asset(src)
      const shown = name ?? info?.name ?? 'file'
      const about = [info ? sizeOf(d, info.size) : '', note ?? ''].filter(Boolean).join(', ')

      return `<li>${chip(signOf(info?.type ?? ''))}<div><b>${esc(shown)}</b><span>${esc(about)}</span></div><a class="tool" href="${esc(url)}" download="${esc(shown)}" aria-label="${esc(`${d.w.download} ${shown}`)}">${icon('download', 17)}</a></li>`
    },
  )}</ul>`
