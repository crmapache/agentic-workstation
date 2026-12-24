import type { ContentWords } from '../words/content.ts'
import { all, EASE, isCalm, putIcon, scrollKind } from './dom.ts'
import { markTab } from './fit.ts'
import { follow } from './follow.ts'
import { player } from './player.ts'
import { zoom } from './zoom.ts'

/** Живое поведение блоков: вкладки, вопросы, сортировка, поиск, ползунок, копирование, сноски. */
const tabs = (box: HTMLElement) => {
  const row = box.querySelector<HTMLElement>(':scope > .tab-row')
  const list = all(box, ':scope > .tab-row [role=tab]')
  const pages = all(box, ':scope > [role=tabpanel]')
  const show = (at: number, isFocus = false) => {
    list.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === at))
      tab.tabIndex = i === at ? 0 : -1
    })
    if (row) markTab(row)
    pages.forEach((page, i) => {
      page.classList.toggle('is-shown', i === at)
      page.inert = i !== at
    })
    if (isFocus) list[at]?.focus()
  }
  list.forEach((tab, i) => {
    tab.onclick = () => show(i)
    tab.onkeydown = (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!step) return
      event.preventDefault()
      show((i + step + list.length) % list.length, true)
    }
  })
}

const valueOf = (row: HTMLTableRowElement, index: number): number | string => {
  const cell = row.cells[index]
  if (cell?.dataset.sort) return Number(cell.dataset.sort)
  const text = cell?.textContent.trim() ?? ''
  const number = Number.parseFloat(text.replace(/[^\d.-]/g, ''))

  return /^\W*\d/.test(text) && !Number.isNaN(number) ? number : text.toLowerCase()
}

const compare = (a: number | string, b: number | string) => {
  if (typeof a === 'number' && typeof b === 'number') return a - b

  return String(a).localeCompare(String(b))
}

/** Строки едут на новые места, а не перескакивают. */
const sortable = (table: HTMLTableElement) => {
  const body = table.tBodies[0]
  if (!body) return
  const heads = all<HTMLTableCellElement>(table, 'thead th')
  heads.forEach((head) => {
    const button = head.querySelector('button')
    if (!button) return
    button.onclick = () => {
      const isDown = head.getAttribute('aria-sort') !== 'descending'
      heads.forEach((one) => one.removeAttribute('aria-sort'))
      head.setAttribute('aria-sort', isDown ? 'descending' : 'ascending')
      const rows = [...body.rows]
      const before = new Map(rows.map((row) => [row, row.getBoundingClientRect().top]))
      const order = [...rows].sort(
        (a, b) =>
          compare(valueOf(a, head.cellIndex), valueOf(b, head.cellIndex)) * (isDown ? -1 : 1),
      )
      body.append(...order)
      if (isCalm()) return
      for (const row of rows) {
        const shift = (before.get(row) ?? 0) - row.getBoundingClientRect().top
        if (shift) {
          row.animate([{ translate: `0 ${shift}px` }, { translate: '0 0' }], {
            duration: 420,
            easing: EASE,
          })
        }
      }
    }
  })
}

/** Поиск по таблице: лишние строки складываются, а не пропадают рывком. */
const filterable = (box: HTMLElement) => {
  const input = box.querySelector('input')
  const empty = box.querySelector('.filter-empty')
  if (!input) return
  const rows = all(box, 'tbody tr')
  input.oninput = () => {
    const want = input.value.trim().toLowerCase()
    let count = 0
    for (const row of rows) {
      const isFit = row.textContent.toLowerCase().includes(want)
      const isBack = isFit && row.classList.contains('is-off')
      row.classList.toggle('is-off', !isFit)
      if (isBack && !isCalm()) row.animate([{ opacity: 0 }, {}], 250)
      row.inert = !isFit
      if (isFit) count++
    }
    empty?.classList.toggle('is-open', count === 0)
    box.classList.toggle('is-filtered', want !== '')
  }
}

/** Метка на картинке и её пояснение светятся вместе. */
const linkedPins = (box: HTMLElement) => {
  const light = (event: PointerEvent) => {
    const target = event.target as Element
    const pin = target.closest<HTMLElement>('[data-pin]')?.dataset.pin
    for (const one of all(box, '[data-pin]')) {
      one.classList.toggle('is-lit', event.type === 'pointerover' && one.dataset.pin === pin)
    }
  }
  box.addEventListener('pointerover', light)
  box.addEventListener('pointerout', light)
}

const copyable = (words: ContentWords) => {
  for (const button of all(document, '[data-copy-text]')) {
    const label = button.querySelector('span')
    const value = button.dataset.copyText ?? ''
    button.onclick = () =>
      void navigator.clipboard.writeText(value).then(() => {
        if (label) label.textContent = words.copied
        button.classList.add('is-done')
        setTimeout(() => {
          if (label) label.textContent = value
          button.classList.remove('is-done')
        }, 1300)
      })
  }
  for (const button of all(document, '[data-copy]')) {
    button.onclick = () =>
      void navigator.clipboard.writeText(button.dataset.copy ?? '').then(() => {
        button.classList.add('is-done')
        putIcon(button, 'check', 16)
        setTimeout(() => {
          button.classList.remove('is-done')
          putIcon(button, 'copy', 16)
        }, 1500)
      })
  }
}

const toggleFold = (button: HTMLElement) => {
  const isOpen = button.getAttribute('aria-expanded') !== 'true'
  const body = button.nextElementSibling as HTMLElement | null
  button.setAttribute('aria-expanded', String(isOpen))
  body?.classList.toggle('is-open', isOpen)
  if (body) body.inert = !isOpen
}

/** Переход внутри страницы: место подсвечивается, чтобы глаз его нашёл. */
const jump = (link: HTMLAnchorElement) => {
  const mark = document.getElementById(decodeURIComponent(link.hash.slice(1)))
  if (!mark) return
  const isNote = Boolean(link.closest('.ref, .notes'))
  mark.scrollIntoView({ behavior: scrollKind(), block: isNote ? 'center' : 'start' })
  if (isNote) {
    mark.animate([{ backgroundColor: 'var(--soft)' }, { backgroundColor: 'transparent' }], {
      duration: 1600,
    })
  }
}

export const mountBehavior = (words: ContentWords) => {
  all(document, '[data-tabs]').forEach(tabs)
  all<HTMLTableElement>(document, 'table.is-sortable').forEach(sortable)
  all(document, '.has-filter').forEach(filterable)
  all(document, '.pins').forEach(linkedPins)
  all(document, '[data-player]').forEach((box) => player(box, words))
  all(document, '.jump, .contents').forEach(follow)
  copyable(words)
  for (const box of all(document, '.split-view')) {
    const range = box.querySelector('input')
    if (range) range.oninput = () => box.style.setProperty('--at', `${range.value}%`)
  }

  document.addEventListener('click', (event) => {
    const target = event.target as Element
    const fold = target.closest<HTMLElement>('[data-fold]')
    if (fold) toggleFold(fold)
    const picture = target.closest<HTMLElement>('[data-zoom]')
    if (picture && !document.documentElement.classList.contains('cm-picking')) zoom(picture, words)
    const inner = target.closest<HTMLAnchorElement>('a[href^="#"]')
    if (inner) {
      event.preventDefault()
      if (!inner.closest('.jump, .contents')) jump(inner)
    }
  })
}
