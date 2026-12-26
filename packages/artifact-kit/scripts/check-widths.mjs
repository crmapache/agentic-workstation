/* global document, getComputedStyle, NodeFilter -- inspect() живёт в странице, а не в Node */
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { checkLeftovers } from './check-leftovers.mjs'

/**
 * Страница артефакта на любой ширине - от телефона до большого экрана (ADR 0284): открыть витрину в
 * Chromium без окна, пройти по ширинам и найти, где текст вылез из своей рамки, налез на соседа,
 * обрезан, сжат в столбик по букве или страница поехала вбок. И не осталось ли на живой странице пустоты
 * после смены ширины и комментариев (check-leftovers.mjs).
 *
 *   pnpm --filter @agentic-workstation/artifact-kit widths                     витрина и тесная страница
 *   ... widths --file page.json                                               своя страница из файла
 *   ... widths --docs stress --widths 390,900 --shots /tmp/pages              со снимками
 *   ... --part 'Схема'                                                       снимки только этих плиток
 */
const { values } = parseArgs({
  options: {
    docs: { type: 'string', default: 'stress,long,long-half,long-side,kit,guide,week,trip,link' },
    widths: { type: 'string', default: '320,360,390,430,520,640,768,900,1024,1180,1440' },
    file: { type: 'string', multiple: true, default: [] },
    shots: { type: 'string' },
    part: { type: 'string' },
  },
})

/** Живёт в странице: что на ней стоит криво. */
const inspect = () => {
  const found = []
  const nameOf = (node) => {
    const at = node.closest('section, .between, .stats, .cover, .group')
    const place = at?.querySelector('h2')?.textContent ?? at?.className ?? 'page'
    const parts = []
    for (let one = node; one && one !== at && parts.length < 4; one = one.parentElement)
      parts.unshift(one.classList[0] ? `.${one.classList[0]}` : one.localName)

    return `${place.slice(0, 40)} › ${parts.join(' ')}`
  }
  const add = (kind, node, text, more = '') =>
    found.push({ kind, at: nameOf(node), text: text.trim().slice(0, 44), more })

  const isShown = (node) =>
    node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  /** Часть, до которой ещё надо прокрутить вбок: на экране её нет. */
  const windowOf = (node) => {
    for (let one = node; one && one !== document.body; one = one.parentElement)
      if (/auto|scroll/.test(getComputedStyle(one).overflowX)) return one.getBoundingClientRect()

    return null
  }
  /** Что от прямоугольника видно: остальное срезала рамка со скрытым краем. */
  const seenOf = (node, r) => {
    let { left, right, top, bottom } = r
    for (let one = node; one && one !== document.body; one = one.parentElement) {
      if (getComputedStyle(one).overflowX === 'visible') continue
      const edge = one.getBoundingClientRect()
      left = Math.max(left, edge.left)
      right = Math.min(right, edge.right)
      top = Math.max(top, edge.top)
      bottom = Math.min(bottom, edge.bottom)
    }

    return { left, right, top, bottom, width: right - left, height: bottom - top }
  }
  /** Оборванное имя, которое целиком стоит в подсказке, - не потеря. */
  const isInTip = (node, text) => {
    const held = node.closest('[data-tip], [title], .col, .chart, .heat')
    const tips = held ? [held, ...held.querySelectorAll('[data-tip]')] : []

    return tips.some((one) => `${one.dataset.tip ?? ''}${one.title}`.includes(text.trim()))
  }
  /** Что листается вбок нарочно: код, ряды чисел, год по дням, формула, меню страницы. */
  const ROLLS = 'pre, .table-wrap[data-view="scroll"], .year-scroll, .formula, .jump > div'
  /** Рамка, которую видит глаз, и прокрутка между ней и текстом. */
  const frameOf = (node) => {
    for (let one = node; one && one !== document.body; one = one.parentElement) {
      const style = getComputedStyle(one)
      if (one !== node && style.overflowX !== 'visible') return null
      // Точка графика - не рамка своей подписи: подпись стоит рядом с ней.
      const isDot = one.localName === 'i' || one.classList.contains('mark')
      const isBox =
        !isDot && style.display !== 'inline' && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
      if (isBox) return one
    }

    return null
  }

  // Ширина листа, а не окна: окно считает своей и полосу прокрутки, и вылезшее прячется под ней.
  const room = document.documentElement.offsetWidth
  if (document.documentElement.scrollWidth - room > 1) {
    const guilty = [...document.querySelectorAll('.aw-sheet *')].filter((node) => {
      const { right, width } = node.getBoundingClientRect()
      if (right - room < 1 || width < 1) return false
      for (let one = node.parentElement; one; one = one.parentElement)
        if (one !== document.body && getComputedStyle(one).overflowX !== 'visible') return false

      return ![...node.children].some((child) => child.getBoundingClientRect().right - room > 1)
    })
    for (const node of guilty.slice(0, 5))
      add('wide', node, node.textContent ?? '', 'за краем окна')
  }

  for (const node of document.querySelectorAll('.aw-sheet *')) {
    if (!/auto|scroll/.test(getComputedStyle(node).overflowX) || node.closest(ROLLS)) continue
    if (node.scrollWidth - node.clientWidth > 1)
      add('rolls', node, node.textContent ?? '', 'листается вбок')
  }

  const texts = []
  const walker = document.createTreeWalker(
    document.querySelector('.aw-sheet'),
    NodeFilter.SHOW_TEXT,
  )
  while (walker.nextNode()) {
    const node = walker.currentNode
    const box = node.parentElement
    const text = node.textContent ?? ''
    if (!text.trim() || !box || !isShown(box) || box.closest('[aria-hidden="true"], pre, math'))
      continue
    // Наклонное имя мерять прямоугольником нечем: смотрим только, чтобы не вышло за лист рисунка.
    const tilted = box.closest('[data-names="slant"] em')
    if (tilted) {
      const { left, bottom } = tilted.getBoundingClientRect()
      const sheet = tilted.closest('.figure').getBoundingClientRect()
      if (left < sheet.left + 4 || bottom > sheet.bottom - 4) add('outside', box, text, 'наклонное')
      continue
    }
    const range = document.createRange()
    range.selectNodeContents(node)
    const view = windowOf(box)
    const all = [...range.getClientRects()].filter(
      (r) =>
        r.width > 1 &&
        r.height > 1 &&
        (!view || (r.left < view.right - 1 && r.right > view.left + 1)),
    )
    const rects = all.map((r) => seenOf(box, r)).filter((r) => r.width > 1 && r.height > 1)
    // Адрес в шапке окна обрывается, как у настоящего браузера.
    const isLost =
      !view && !box.closest('.screen') && all.some((r) => r.width - seenOf(box, r).width > 2)
    if (isLost && !isInTip(box, text)) add('clipped', box, text, 'срезано краем')
    if (!rects.length) continue

    const frame = frameOf(box)
    const edge = frame?.getBoundingClientRect()
    const out =
      edge && Math.max(...rects.map((r) => Math.max(edge.left - r.left, r.right - edge.right)))
    if (out > 1.5)
      add('outside', box, text, `на ${Math.round(out)} из ${frame.classList[0] ?? frame.localName}`)
    const low = edge && Math.max(...rects.map((r) => r.bottom - r.height * 0.2 - edge.bottom))
    if (low > 1.5) add('below', box, text, `на ${Math.round(low)}`)

    const style = getComputedStyle(box)
    if (
      !isInTip(box, text) &&
      !box.closest('.screen') &&
      /hidden|clip/.test(style.overflowX) &&
      box.scrollWidth - box.clientWidth > 1
    )
      add('cut', box, text, `${box.clientWidth} из ${box.scrollWidth}`)

    // Слово, разорванное посередине без переноса.
    let split = ''
    for (const match of text.matchAll(/[\p{L}\p{N}]{3,18}/gu)) {
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const tops = new Set(
        [...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)),
      )
      if (tops.size > 1) split = match[0]
    }
    // Слово, которое браузер перенёс по слогам, стоит как надо: с какой длины - говорят стили.
    const least = Number.parseInt(style.hyphenateLimitChars, 10) || 5
    if (split && !(split.length >= least - 1 && style.hyphens === 'auto'))
      add('broken', box, split, text.trim().slice(0, 30))

    const lines = new Set(rects.map((r) => Math.round(r.top))).size
    if (lines > 3 && text.trim().length / lines < 6) add('squeezed', box, text, `${lines} строк`)
    for (const r of rects) {
      const pad = r.height * 0.24
      texts.push({
        node: box,
        text,
        left: r.left,
        right: r.right,
        top: r.top + pad,
        bottom: r.bottom - pad,
      })
    }
  }

  texts.sort((a, b) => a.top - b.top)
  const seen = new Set()
  texts.forEach((a, i) => {
    for (let j = i + 1; j < texts.length && texts[j].top < a.bottom; j += 1) {
      const b = texts[j]
      if (a.node === b.node || a.node.contains(b.node) || b.node.contains(a.node)) continue
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      const key = `${a.text}|${b.text}`
      if (x > 2 && y > 2 && !seen.has(key)) {
        seen.add(key)
        add('overlap', a.node, a.text, `и «${b.text.trim().slice(0, 30)}»`)
      }
    }
  })

  return found
}

const server = await createServer({
  root: resolve(import.meta.dirname, '..'),
  logLevel: 'error',
  server: { port: 0, strictPort: false },
})
await server.listen()
const { port } = server.httpServer.address()
const browser = await chromium.launch()
const widths = values.widths.split(',').map(Number)
const pages = [
  ...(values.file.length ? [] : values.docs.split(',').map((doc) => ({ name: doc, doc }))),
  ...values.file.map((file) => ({ name: file.split('/').at(-1), doc: 'custom', file })),
]
let total = 0

try {
  for (const { name, doc, file } of pages) {
    const tab = await browser.newPage()
    if (file) {
      const body = await readFile(file, 'utf8')
      await tab.route('**/custom-doc.json', (route) =>
        route.fulfill({ contentType: 'application/json', body }),
      )
    }
    const seen = new Map()
    for (const width of widths) {
      await tab.setViewportSize({ width, height: 900 })
      await tab.goto(`http://127.0.0.1:${port}/demo.html?doc=${doc}&still&comments=off&as=owner`)
      await tab.waitForSelector('.aw-sheet .doc')
      await tab.evaluate(() => document.fonts.ready)
      await tab.waitForTimeout(150)
      if (values.shots) {
        await mkdir(values.shots, { recursive: true })
        const parts = values.part
          ? await tab.locator('section, .stats, .cover', { hasText: values.part }).all()
          : [tab.locator('.aw-sheet')]
        for (const [i, part] of parts.entries())
          await part.screenshot({
            path: join(values.shots, `${name}-${width}${i ? `-${i}` : ''}.png`),
          })
      }
      for (const { kind, at, text, more } of await tab.evaluate(inspect)) {
        const key = `${kind} · ${at} · ${text}`
        const known = seen.get(key) ?? { widths: [], more }
        known.widths.push(width)
        seen.set(key, known)
      }
    }
    const address = `http://127.0.0.1:${port}/demo.html?doc=${doc}`
    for (const { kind, at, text, width } of await checkLeftovers(tab, address))
      seen.set(`${kind} · ${at} · ${text}`, { widths: [width], more: 'пустота' })
    await tab.close()
    total += seen.size
    console.log(`\n${name}: ${seen.size ? `${seen.size} мест` : 'чисто'}`)
    for (const [key, at] of [...seen].sort(([a], [b]) => a.localeCompare(b)))
      console.log(`  ${key}  (${at.more})  [${at.widths.join(' ')}]`)
  }
} finally {
  await browser.close()
  await server.close()
}

process.exitCode = total ? 1 : 0
