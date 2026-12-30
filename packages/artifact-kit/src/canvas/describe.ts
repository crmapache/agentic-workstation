import type { PickedElement } from './messages.ts'

/** Элемент холста словами: агент находит его в своих файлах, человек узнаёт на чипе. */
const NAME_MAX = 60
const TEXT_MAX = 300
const INSIDE_MAX = 4

const PRESSED = 'button, a[href], [role="button"], [role="tab"], input, select, textarea, label'

const WORDS: Readonly<Record<string, string>> = {
  a: 'Link',
  img: 'Image',
  svg: 'Icon',
  input: 'Field',
  textarea: 'Field',
  select: 'Field',
  p: 'Text',
  span: 'Text',
  li: 'List item',
  table: 'Table',
  tr: 'Table row',
  td: 'Table cell',
  th: 'Table cell',
  nav: 'Navigation',
  header: 'Header',
  footer: 'Footer',
  section: 'Section',
  video: 'Video',
}

const line = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()

  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

/** Показали на значок внутри кнопки - речь о кнопке; линия внутри рисунка - о рисунке. */
export const pickedOf = (node: Element): Element => {
  const pressed = node.closest(PRESSED)
  if (pressed) return pressed

  return node.closest('svg') ?? node
}

const wordOf = (node: Element): string => {
  const tag = node.localName
  const role = node.getAttribute('role')
  if (tag === 'button' || role === 'button') return 'Button'
  if (role === 'tab') return 'Tab'
  if (/^h[1-6]$/.test(tag)) return 'Heading'

  return WORDS[tag] ?? 'Block'
}

const saidOf = (node: Element): string => {
  const own = ['aria-label', 'alt', 'placeholder', 'title']
    .map((name) => node.getAttribute(name))
    .find((value) => value?.trim())
  const text = node instanceof HTMLElement ? node.innerText : node.textContent

  return text?.trim() ? text : (own ?? '')
}

const stepOf = (node: Element): string => {
  const classes = [...node.classList].slice(0, 3).map((name) => `.${CSS.escape(name)}`)
  const twins = [...(node.parentElement?.children ?? [])].filter(
    (one) => one.localName === node.localName,
  )
  const place = twins.length > 1 ? `:nth-of-type(${twins.indexOf(node) + 1})` : ''

  return `${CSS.escape(node.localName)}${classes.join('')}${place}`
}

/** Самый короткий путь, по которому элемент один на странице. */
const selectorOf = (node: Element): string => {
  const steps: string[] = []

  for (let one: Element | null = node; one && one !== document.documentElement;) {
    // Один компонент в вариантах A и B даёт два одинаковых id: такой указал бы на чужой вариант.
    const own = one.id && `#${CSS.escape(one.id)}`
    if (own && document.querySelectorAll(own).length === 1) {
      steps.unshift(own)
      break
    }
    steps.unshift(stepOf(one))
    if (document.querySelectorAll(steps.join(' > ')).length === 1) break
    one = one.parentElement
  }

  return steps.join(' > ')
}

/** Под какими заголовками стоит элемент: по ним видно, о каком варианте речь. */
const insideOf = (node: Element): string[] => {
  const trail: { level: number; text: string }[] = []

  for (const heading of document.querySelectorAll('h1, h2, h3, h4')) {
    if (heading.contains(node)) break
    if (!(heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) break
    const level = Number(heading.localName.slice(1))
    while (trail.length && (trail.at(-1)?.level ?? 0) >= level) trail.pop()
    trail.push({ level, text: line(heading.textContent, 80) })
  }
  const variant = node.closest('[data-variant]')?.getAttribute('data-variant')
  const named = [...trail.map(({ text }) => text), ...(variant ? [`Variant ${variant}`] : [])]

  return named.filter(Boolean).slice(-INSIDE_MAX)
}

export const describe = (node: Element): PickedElement => {
  const { x, y, width, height } = node.getBoundingClientRect()
  const said = saidOf(node)
  const short = line(said, NAME_MAX)

  return {
    name: short ? `${wordOf(node)} “${short}”` : wordOf(node),
    selector: selectorOf(node).slice(0, 500),
    text: line(said, TEXT_MAX),
    inside: insideOf(node),
    box: { x, y, width, height },
  }
}
