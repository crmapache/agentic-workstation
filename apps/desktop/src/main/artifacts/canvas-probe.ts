/**
 * Что проверка спрашивает у черновика холста: выражения выполняются в отдельном мире страницы
 * (Page.createIsolatedWorld), и подменённые прототипом функции на ответ не влияют. Ответ - данные чужой страницы.
 */

/** Всё, что ещё движется или грузится, доиграло; бесконечная анимация не держит. */
const SETTLE = `(async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const within = (work, ms) => Promise.race([work.catch(() => undefined), wait(ms)])
  // Ленивая картинка ниже экрана сама не загрузится: и ждали бы её зря, и пропажи не заметили.
  for (const one of document.images) one.loading = 'eager'
  await within(document.fonts.ready, 3000)
  await within(Promise.all([...document.images].map((one) => one.decode().catch(() => undefined))), 3000)
  const ending = document.getAnimations().filter((one) => Number.isFinite(one.effect?.getComputedTiming().endTime))
  await within(Promise.all(ending.map((one) => one.finished.catch(() => undefined))), 1500)
  await wait(200)
})()`

/** Высота страницы, пуста ли она и что вылезло вправо за край. */
const MEASURE = `(() => {
  const root = document.documentElement
  const name = (node) => {
    const classes = [...node.classList].slice(0, 2).map((one) => '.' + one).join('')
    const text = (node.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 40)
    return node.localName + (node.id ? '#' + node.id : classes) + (text ? ' "' + text + '"' : '')
  }
  const isCut = (node) => {
    for (let one = node.parentElement; one && one !== document.body && one !== root; one = one.parentElement) {
      if (getComputedStyle(one).overflowX !== 'visible') return true
    }
    return false
  }
  const wide = []
  if (root.scrollWidth > innerWidth + 1) {
    for (const node of document.body?.querySelectorAll('*') ?? []) {
      const box = node.getBoundingClientRect()
      if (box.width === 0 || box.right <= innerWidth + 1 || isCut(node)) continue
      if ([...node.children].some((one) => one.getBoundingClientRect().right > innerWidth + 1)) continue
      wide.push(name(node) + ' sticks out by ' + Math.round(box.right - innerWidth) + ' px')
      if (wide.length === 5) break
    }
  }
  // Нарисовано - слова, картинка, фон или рамка; части веб-компонентов лежат в своём дереве.
  const DRAWN = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'input', 'button', 'textarea', 'select'])
  const isDrawn = (node) => {
    const box = node.getBoundingClientRect()
    if (!box.width || !box.height) return false
    const style = getComputedStyle(node)
    const isFilled = !/^(transparent|rgba\\(.*, 0\\))$/.test(style.backgroundColor) || style.backgroundImage !== 'none'
    const words = [...node.childNodes].some((one) => one.nodeType === 3 && one.data.trim())
    return DRAWN.has(node.localName) || isFilled || parseFloat(style.borderTopWidth) > 0 || words
  }
  const isAnyDrawn = (from) => {
    for (const node of from.querySelectorAll('*')) {
      if (isDrawn(node) || (node.shadowRoot && isAnyDrawn(node.shadowRoot))) return true
    }
    return false
  }
  return {
    height: Math.ceil(root.scrollHeight),
    width: Math.ceil(root.scrollWidth),
    isEmpty: !document.body || (!document.body.innerText.trim() && !isAnyDrawn(document.body)),
    wide,
  }
})()`

export type Measured = { height: number; width: number; isEmpty: boolean; wide: string[] }

/** Середина элемента по селектору; null - такого нет или он без размера. */
const pointOf = (selector: string) => `(() => {
  let node = null
  try { node = document.querySelector(${JSON.stringify(selector)}) } catch { return null }
  if (!node) return null
  node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const box = node.getBoundingClientRect()
  return box.width && box.height ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null
})()`

export const PROBES = { settle: SETTLE, measure: MEASURE, pointOf }
