import { icon } from '../draw/html.ts'
import type { Lang } from '../schema/plain.ts'
import { dirOf, langOf, LANG_NAMES, interfaceWords } from '../words/interface.ts'
import { el, all, kept } from './dom.ts'

/**
 * Язык веб-интерфейса: по браузеру гостя, а выбранный им самим важнее. Список свой: сверху три
 * основных, ниже остальные; подсветка строки одна и переезжает за курсором и стрелками. С
 * клавиатуры: стрелки, Home, End, первые буквы, Enter и Esc.
 */
const CHOICE = 'aw-artifact-lang'
const MAIN: readonly Lang[] = ['en', 'es', 'pt']
const ORDER = [
  ...LANG_NAMES.filter(([code]) => MAIN.includes(code)),
  ...LANG_NAMES.filter(([code]) => !MAIN.includes(code)),
]

export const pickLang = (): Lang =>
  langOf(kept.read(CHOICE)) ??
  navigator.languages.map((code) => langOf(code)).find((code) => code !== null) ??
  'en'

const nativeOf = (lang: Lang) => LANG_NAMES.find(([code]) => code === lang)?.[1] ?? lang

export const mountLanguage = (start: Lang, onChange: (lang: Lang) => void) => {
  let lang = start
  const rowsHtml = ORDER.map(
    ([code, name], i) =>
      `${i === MAIN.length ? '<hr>' : ''}<div role="option" id="lang-${code}" data-code="${code}"><b lang="${code}" dir="${dirOf(code)}">${name}</b><span></span><em>${icon('check', 13)}</em></div>`,
  ).join('')
  const box = el('div', {
    className: 'lang',
    innerHTML: `<button type="button" class="lang-button" aria-haspopup="listbox" aria-expanded="false">${icon('globe', 17)}<span class="cap"></span>${icon('chevron-down', 15)}</button><div class="lang-pop"><div class="lang-list" role="listbox" tabindex="-1"><i class="lang-glide"></i>${rowsHtml}</div></div>`,
  })
  const [button] = all(box, '.lang-button')
  const [pop] = all(box, '.lang-pop')
  const [list] = all(box, '.lang-list')
  const [glide] = all(box, '.lang-glide')
  const rows = all(box, '[role=option]')
  if (!button || !pop || !list || !glide) return
  pop.inert = true

  const show = () => {
    const words = interfaceWords(lang)
    const names = new Intl.DisplayNames([lang], { type: 'language' })
    const [shown] = all(button, '.cap')
    if (shown) shown.textContent = nativeOf(lang)
    button.setAttribute('aria-label', `${words.language}: ${nativeOf(lang)}`)
    list.setAttribute('aria-label', words.language)
    for (const row of rows) {
      const code = row.dataset.code as Lang
      const name = names.of(code) ?? code
      const translated = name.charAt(0).toLocaleUpperCase(lang) + name.slice(1)
      const [other] = all(row, 'span')
      row.setAttribute('aria-selected', String(code === lang))
      if (other)
        other.textContent =
          translated.toLowerCase() === nativeOf(code).toLowerCase() ? '' : translated
    }
  }

  let at = 0
  const move = (to: number, isScroll = true) => {
    at = Math.max(0, Math.min(rows.length - 1, to))
    const row = rows[at]
    if (!row) return
    glide.style.translate = `0 ${row.offsetTop}px`
    glide.style.height = `${row.offsetHeight}px`
    if (isScroll) row.scrollIntoView({ block: 'nearest' })
    list.setAttribute('aria-activedescendant', row.id)
  }
  const isOpen = () => pop.classList.contains('is-open')
  const close = (isBack = false) => {
    if (!isOpen()) return
    pop.classList.remove('is-open')
    pop.inert = true
    button.setAttribute('aria-expanded', 'false')
    if (isBack) button.focus()
  }
  const open = () => {
    pop.inert = false
    glide.classList.add('is-still')
    move(rows.findIndex((row) => row.dataset.code === lang))
    void glide.offsetWidth
    glide.classList.remove('is-still')
    pop.classList.add('is-open')
    button.setAttribute('aria-expanded', 'true')
    list.focus({ preventScroll: true })
  }
  const choose = (row: HTMLElement | undefined) => {
    const code = langOf(row?.dataset.code)
    if (!code) return
    lang = code
    kept.write(CHOICE, code)
    show()
    setTimeout(() => close(true), 170)
    onChange(code)
  }
  const rowOf = (event: Event) =>
    event.target instanceof Element ? event.target.closest<HTMLElement>('[role=option]') : null

  button.onclick = () => (isOpen() ? close() : open())
  list.onclick = (event) => {
    const row = rowOf(event)
    if (row) choose(row)
  }
  list.onpointermove = (event) => {
    const row = rowOf(event)
    if (row && rows[at] !== row) move(rows.indexOf(row), false)
  }

  let typed = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  const seek = (letter: string) => {
    typed += letter.toLowerCase()
    clearTimeout(timer)
    timer = setTimeout(() => {
      typed = ''
    }, 700)
    const hit = rows.findIndex((row) =>
      all(row, 'b, span').some((part) => part.textContent.toLowerCase().startsWith(typed)),
    )
    if (hit >= 0) move(hit)
  }
  list.onkeydown = (event) => {
    const step = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
    if (step !== undefined) {
      event.preventDefault()
      move(step)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(rows[at])
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      close(true)
    } else if (event.key === 'Tab') close()
    else if (event.key.length === 1) seek(event.key)
  }
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Node && box.contains(event.target))) close()
  })
  show()
  document.querySelector('.doc')?.append(box)
}
