/* global document, innerHeight, scrollTo, getSelection -- части ниже живут в странице, а не в Node */
import { BLOCKS } from '../src/comments/anchors.ts'

/**
 * Пустота, которой на странице быть не должно. Открытая страница живёт часами (ADR 0287), и её размер
 * меняется под руками: рядом открыли чат, раскрыли ответ, отобрали строки. Всё погашенное и уже убранное
 * при этом остаётся на старых местах и не должно держать ни прокрутку, ни высоту плитки. Поэтому страница
 * здесь одна на всю проверку, без перезагрузки: на узкой трогаем комментарии внизу, на широкой - у
 * правого края, и каждый раз меряем её после обратной смены ширины.
 */
const NARROW = 360
const WIDE = 1440

/** Навести на блок у края страницы и пройти по всему, что слой комментариев на нём рисует. */
const touchComments = async (tab, edge) => {
  const spot = await tab.evaluate(
    ([blocks, side]) => {
      const onScreen = (node) => {
        const { top, width } = node.getBoundingClientRect()

        return width > 0 && top > 70 && top < innerHeight - 120
      }
      scrollTo(0, document.documentElement.scrollHeight)
      const seen = [...document.querySelectorAll(blocks)].filter(onScreen)
      const far = (node) => node.getBoundingClientRect()[side === 'right' ? 'left' : 'top']
      const block = seen.sort((a, b) => far(b) - far(a))[0]
      if (!block) return null
      const { left, top } = block.getBoundingClientRect()
      const text = document.createRange()
      text.selectNodeContents(block)
      getSelection().removeAllRanges()
      getSelection().addRange(text)

      return { x: left + 12, y: top + 12 }
    },
    [BLOCKS, edge],
  )
  if (!spot) return false
  await tab.waitForTimeout(60)
  await tab.evaluate(() => getSelection().removeAllRanges())
  await tab.mouse.move(spot.x, spot.y)
  await tab.locator('.cm-plus.is-on').click()
  await tab.locator('.is-draft textarea').fill('Leftover')
  await tab.locator('.is-draft .cm-send').click()
  await tab.locator('.cm-thread.is-active .cm-settle').click()
  await tab.keyboard.press('Escape')
  await tab.keyboard.press('Escape')
  // Курсор ушёл со страницы: к разделителю или к кнопке панели.
  await tab.mouse.move(0, 0)

  return true
}

/** Сколько у прокрутки лишнего под листом и сбоку от него. */
const spare = () => {
  const { offsetWidth, scrollWidth, scrollHeight } = document.documentElement
  const sheet = document.querySelector('.aw-sheet').getBoundingClientRect().height

  return {
    below: Math.round(scrollHeight - Math.max(sheet, innerHeight)),
    aside: scrollWidth - offsetWidth,
  }
}

/** Высоты плиток, которым есть что сложить: открытый ответ или таблица с поиском. */
const heights = () =>
  [...document.querySelectorAll('main > section')]
    .filter((tile) => tile.querySelector('[data-fold], .has-filter input'))
    .map((tile) => ({
      name: tile.querySelector('h2')?.textContent ?? '',
      height: tile.getBoundingClientRect().height,
    }))

/** Закрыть все ответы и отобрать в таблицах ни одной строки. */
const shrinkTiles = () => {
  for (const fold of document.querySelectorAll('[data-fold][aria-expanded="true"]')) fold.click()
  for (const input of document.querySelectorAll('.has-filter input')) {
    input.value = 'zzzz'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
}

export const checkLeftovers = async (tab, address) => {
  const found = []
  const resize = async (width) => {
    await tab.setViewportSize({ width, height: 900 })
    await tab.waitForTimeout(250)
  }
  const measure = async (width) => {
    const { below, aside } = await tab.evaluate(spare)
    if (below > 1) found.push({ kind: 'empty', at: 'page', text: `под листом ${below}`, width })
    if (aside > 1) found.push({ kind: 'empty', at: 'page', text: `сбоку ${aside}`, width })
  }

  await resize(NARROW)
  await tab.goto(`${address}&still&as=owner&key=leftovers`)
  await tab.waitForSelector('.cm-toggle')
  await tab.evaluate(() => document.fonts.ready)
  await tab.waitForTimeout(150)

  // На узкой плитки стоят по одной: на широкой соседняя в ряду держит высоту по праву.
  const before = await tab.evaluate(heights)
  await tab.evaluate(shrinkTiles)
  await tab.waitForTimeout(600)
  const after = await tab.evaluate(heights)
  for (const [i, { name, height }] of after.entries())
    if (height > before[i].height - 8)
      found.push({ kind: 'empty', at: name, text: 'плитка не сжалась', width: NARROW })

  for (const [from, to, edge] of [
    [NARROW, WIDE, 'bottom'],
    [WIDE, NARROW, 'right'],
  ]) {
    await resize(from)
    if (!(await touchComments(tab, edge))) continue
    await measure(from)
    await resize(to)
    await measure(to)
  }

  return found
}
