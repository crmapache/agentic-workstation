import type { Draw } from './context.ts'
import { cap, each, icon } from './html.ts'

/** Общее у рисунков с данными: рамка с подписью, легенда, оси, плавная линия. */
export interface Head {
  title: string
  note?: string | undefined
}

export const figure = (d: Draw, { title, note }: Head, body: string, keys = '', isWide = false) =>
  `<figure class="figure${isWide ? ' is-wide' : ''}"><figcaption><b>${d.text(title)}</b>${note ? `<span>${d.text(note)}</span>` : ''}</figcaption>${keys}${body}</figure>`

/** Один ряд в легенде не нужен: его имя уже в заголовке. */
export const legend = (names: readonly string[], tone: 'c' | 'l' = 'c') =>
  names.length < 2
    ? ''
    : `<div class="legend">${each(names, (name, i) => `<span class="key"><i style="--c:var(--${tone}${i + 1})"></i>${cap(name)}</span>`)}</div>`

/** Ровный шаг сетки: 1, 2, 2.5 или 5 на степень десяти, чтобы линий вышло от трёх до шести. */
export const stepFor = (span: number, wanted = 5): number => {
  if (!(span > 0)) return 1
  const rough = span / wanted
  const power = 10 ** Math.floor(Math.log10(rough))
  const best = [1, 2, 2.5, 5, 10].find((k) => k * power >= rough) ?? 10

  return best * power
}

export interface Scale {
  low: number
  high: number
  ticks: number[]
}

/** Границы, которые назвал автор: шаг, что делит их на целое число клеток, или хотя бы ровный. */
const evenStep = (span: number) => {
  const power = 10 ** Math.floor(Math.log10(span / 4))
  const sizes = [1, 2, 2.5, 3, 4, 5, 6, 10, 20, 25].map((size) => size * power)

  return (
    sizes.find((size) => {
      const count = span / size

      return count >= 3 && count <= 6 && Math.abs(count - Math.round(count)) < 1e-6
    }) ?? stepFor(span)
  )
}

/** Шкала под данные: края - на целом шаге. isExact - края заданы и двигаться не должны. */
export const scaleOf = (low: number, high: number, step?: number, isExact = false): Scale => {
  const span = high - low
  const size = step && span / step <= 12 ? step : isExact ? evenStep(span) : stepFor(span)
  const from = isExact ? low : Math.floor(low / size + 1e-9) * size
  const to = isExact ? high : Math.max(from + size, Math.ceil(high / size - 1e-9) * size)
  const count = Math.floor((to - from) / size + 1e-6)

  return {
    low: from,
    high: to,
    ticks: Array.from({ length: count + 1 }, (_, i) => Number((from + i * size).toPrecision(12))),
  }
}

/** Подписи оси: числа от ста тысяч - коротко, иначе они занимали бы треть узкого графика. */
export const ticksOf = (
  d: Draw,
  { low, high }: Scale,
  { prefix = '', unit = '' }: { prefix?: string | undefined; unit?: string | undefined } = {},
) => {
  const isBig = Math.max(Math.abs(low), Math.abs(high)) >= 100_000

  return (value: number) =>
    isBig
      ? `${value < 0 ? '-' : ''}${prefix}${d.short(Math.abs(value))}${unit}`
      : d.shown(value, { prefix, unit })
}

export const grid = ({ ticks, low, high }: Scale, shown: (value: number) => string) =>
  `<div class="grid">${each(ticks, (tick) => `<span class="tick" style="bottom:${((tick - low) / (high - low)) * 100}%"><em>${shown(tick)}</em></span>`)}</div>`

/** Место под цифры слева - по самой длинной из них. */
export const room = ({ ticks }: Scale, shown: (value: number) => string) =>
  `--axis:${Math.max(...ticks.map((tick) => shown(tick).length)) * 8 + 16}px`

/** Рисунок без подписей: подписи - HTML поверх, их кегль не зависит от ширины графика. */
export const canvas = (body: string, className = '') =>
  `<svg class="${className}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`

export type Point = readonly [x: number, y: number]

/** Плавная линия через точки без выбросов вверх и вниз (монотонные касательные). */
export const smooth = (points: readonly Point[]): string => {
  const at = (i: number): Point => points[i] ?? [0, 0]
  const n = points.length
  if (n < 2) return n ? `M${at(0).join(' ')}` : ''
  const slope = Array.from({ length: n - 1 }, (_, i) => {
    const run = at(i + 1)[0] - at(i)[0]

    return run ? (at(i + 1)[1] - at(i)[1]) / run : 0
  })
  const s = (i: number) => slope[i] ?? 0
  const lean = (i: number) => {
    if (i === 0) return s(0)
    if (i === n - 1) return s(n - 2)

    return s(i - 1) * s(i) <= 0 ? 0 : (2 * s(i - 1) * s(i)) / (s(i - 1) + s(i))
  }
  let path = `M${at(0)[0].toFixed(2)} ${at(0)[1].toFixed(2)}`
  for (let i = 1; i < n; i++) {
    const [px, py] = at(i - 1)
    const [x, y] = at(i)
    const h = (x - px) / 3
    path += `C${(px + h).toFixed(2)} ${(py + lean(i - 1) * h).toFixed(2)} ${(x - h).toFixed(2)} ${(y - lean(i) * h).toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`
  }

  return path
}

/** Как подписана ось: стрелка вместо слов «вверх» и «вправо» - одинаково на всех языках. */
export const axisNames = (y: string, x: string, size?: string) =>
  `<p class="axis-names"><span>${icon('arrow-up', 13)}${cap(y)}</span><span>${icon('arrow-right', 13)}${cap(x)}</span>${size ? `<span><i></i>${cap(size)}</span>` : ''}</p>`
