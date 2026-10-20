import { CODE_FONT_FACES, CODE_FONT_FAMILY } from '@amazing-ide/ui/code-font'

import { POSTER_SKIP, POSTER_MAX_WIDTH, POSTER_MIN_WIDTH } from './stats.constants'

/**
 * Картинка «поделиться» - это сам экран, а не второй его рисунок: живой узел клонируется,
 * раскладывается вне экрана на ширине картинки (страничные стили действуют - тот же
 * документ), его посчитанные стили вписываются в каждый элемент, и всё это рисуется в
 * canvas через SVG foreignObject. Стили вписываются, а не берутся листами: в собранной IDE
 * страница с file://, и листы CSS оттуда не читаются. Шрифт кода едет внутри картинки
 * (как в ACC): SVG-картинка не видит шрифтов документа и не грузит ничего извне, и без
 * этого цифры и подписи вставали системным моноширинным вместо JetBrains Mono.
 */

/** Сколько у картинки пикселей на пиксель экрана: скриншот тёмной панели смотрят на ярких. */
const SCALE = 2

/** Больше этого по стороне canvas молча не рисуется - тогда без удвоения. */
const CANVAS_LIMIT = 12_000

export type PosterOptions = {
  /** Ширина раскладки; нет - как экран, но не уже четырёх плиток в ряд. */
  width?: number | undefined
  /**
   * Образцы над и под клоном - шапка картинки и подпись. На экране они спрятаны (hidden),
   * в картинку идут их копии без него.
   */
  before?: HTMLElement | null | undefined
  after?: HTMLElement | null | undefined
  /** Фон картинки: canvas начинается прозрачным. */
  background: string
}

/** Значения свойств «пустого» элемента того же тега: вписывается только отличие от них. */
const defaultsOf = (() => {
  const cache = new Map<string, Map<string, string>>()

  return (element: Element, sandbox: HTMLElement): Map<string, string> => {
    const tag = `${element.namespaceURI ?? ''}:${element.localName}`
    const known = cache.get(tag)

    if (known) return known

    const probe = document.createElementNS(element.namespaceURI, element.localName)

    sandbox.append(probe)

    const computed = getComputedStyle(probe)
    const values = new Map(Array.from(computed, (name) => [name, computed.getPropertyValue(name)]))

    probe.remove()
    cache.set(tag, values)

    return values
  }
})()

/**
 * Общие правила окна (base.css), которые у пустого элемента страницы те же, что у
 * клона, - и потому не вписываются в элементы: в картинке их нет, если не сказать.
 * Без box-sizing отступы шапки карточки выталкивали «See All» за её край, без font у
 * кнопок - вкладки вставали шрифтом кнопки по умолчанию.
 */
const BASE_RULES = '*,*::before,*::after{box-sizing:border-box}button{font:inherit;color:inherit}'

/** Наследуемое, что у пустого элемента страницы и так такое же, - и потому не вписывается. */
const INHERITED = ['font-family', 'font-size', 'line-height', 'color'] as const

/**
 * Наследуемое начало клона - от экрана, атрибутом обёртки картинки. Вписывается только
 * отличие от пустого элемента страницы, а пустой наследует шрифт окна, - и в картинке, где
 * страницы нет, текст без своего шрифта вставал шрифтом с засечками по умолчанию.
 */
const inherited = (screen: HTMLElement): string => {
  const computed = getComputedStyle(screen)

  return INHERITED.map((name) => `${name}:${computed.getPropertyValue(name)}`)
    .join(';')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
}

/** Размеры, которые у кусочка текста задаёт сам текст. */
const TEXT_SIZES = new Set(['width', 'height', 'inline-size', 'block-size'])

/**
 * Кусочек текста без вложенных элементов: его размер в картинке считается заново. Картинка
 * рисует текст без дробных сдвигов букв, и строка выходит на пару пикселей шире, чем на
 * экране, - вписанная экранная ширина переносила «See All» и резала «best 1».
 */
const isTextLeaf = (element: Element) =>
  element.childElementCount === 0 && (element.textContent ?? '').trim() !== ''

/**
 * Кусочек текста, стоявший на экране одной строкой, и в картинке - одной строкой: колонка
 * сетки или ряда вокруг него вписана экранной шириной, и лишние пиксели строки иначе
 * переносили бы её на вторую.
 */
const isOneLine = (element: Element, computed: CSSStyleDeclaration) => {
  const lineHeight = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.2

  return element.getBoundingClientRect().height < lineHeight * 1.5
}

/**
 * Посчитанные стили каждого элемента - в его атрибут style. Сначала считаются все, потом
 * вписываются: снятый класс предка отменял бы правила потомков, завязанные на него
 * (`.row .delta`), - и цвета и кегли таких потомков в картинку не доезжали.
 */
const inlineStyles = (root: Element, sandbox: HTMLElement) => {
  const elements = [root, ...Array.from(root.querySelectorAll('*'))]
  const styles = elements.map((element) => {
    const computed = getComputedStyle(element)
    const defaults = defaultsOf(element, sandbox)
    const declarations: string[] = []
    const sizedByText = isTextLeaf(element)

    for (const name of Array.from(computed)) {
      const value = computed.getPropertyValue(name)

      if (sizedByText && TEXT_SIZES.has(name)) continue
      if (value !== defaults.get(name)) declarations.push(`${name}:${value}`)
    }

    if (sizedByText && isOneLine(element, computed)) declarations.push('white-space:nowrap')

    return declarations.join(';')
  })

  elements.forEach((element, index) => {
    element.setAttribute('style', styles[index] ?? '')
    element.removeAttribute('class')
  })
}

/** Клон, развёрнутый целиком: прокрутка в панели не обрезает картинку. */
const unfold = (original: Element, clone: Element) => {
  const { overflowY } = getComputedStyle(original)

  if ((overflowY === 'auto' || overflowY === 'scroll') && clone instanceof HTMLElement) {
    clone.style.overflow = 'visible'
    clone.style.height = 'auto'
    clone.style.maxHeight = 'none'
  }

  Array.from(original.children).forEach((child, index) => {
    const twin = clone.children[index]

    if (twin) unfold(child, twin)
  })
}

/** Файл шрифта - data URL: картинка SVG не берёт ничего по адресу, даже свои файлы. */
const asDataUrl = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob()

  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.addEventListener('load', () =>
      resolve(typeof reader.result === 'string' ? reader.result : ''),
    )
    reader.addEventListener('error', () => reject(reader.error ?? new Error('шрифт не прочитался')))
    reader.readAsDataURL(blob)
  })
}

/** Шрифт кода для картинки - один раз на окно; не прочитался - в следующий раз заново. */
let codeFont: Promise<string> | null = null

const codeFontCss = (): Promise<string> => {
  codeFont ??= Promise.all(
    CODE_FONT_FACES.map(
      async ({ url, unicodeRange }) =>
        `@font-face{font-family:'${CODE_FONT_FAMILY}';font-style:normal;font-weight:100 800;` +
        `src:url(${await asDataUrl(url)}) format('woff2');unicode-range:${unicodeRange}}`,
    ),
  )
    .then((faces) => faces.join(''))
    .catch((error: unknown) => {
      console.warn('[stats] шрифт кода для картинки не прочитался:', error)
      codeFont = null

      return ''
    })

  return codeFont
}

const loadImage = (source: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()

    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', () => reject(new Error('картинка не нарисовалась')))
    image.src = source
  })

/**
 * Нарисовать узел картинкой PNG; ответ - base64 без префикса data URL (так он едет в
 * главный процесс). Что помечено POSTER_SKIP (кнопки сохранения), в картинку не идёт.
 */
export const drawPoster = async (screen: HTMLElement, options: PosterOptions): Promise<string> => {
  const width = Math.round(
    options.width ?? Math.min(POSTER_MAX_WIDTH, Math.max(POSTER_MIN_WIDTH, screen.clientWidth)),
  )
  const holder = document.createElement('div')
  const stage = document.createElement('div')
  const clone = screen.cloneNode(true) as HTMLElement

  holder.setAttribute('style', `position:fixed;left:-30000px;top:0;width:${width}px`)
  stage.setAttribute(
    'style',
    `width:${width}px;box-sizing:border-box;background:${options.background}`,
  )
  unfold(screen, clone)
  clone.style.height = 'auto'

  for (const skipped of Array.from(clone.querySelectorAll(`[${POSTER_SKIP}]`))) skipped.remove()

  const copyOf = (node: HTMLElement | null | undefined) => {
    const copy = node?.cloneNode(true)

    if (!(copy instanceof HTMLElement)) return []

    copy.hidden = false

    return [copy]
  }

  stage.append(...copyOf(options.before), clone, ...copyOf(options.after))
  holder.append(stage)
  document.body.append(holder)

  try {
    // Кадр на раскладку клона по ширине картинки - стили считаются уже с ней.
    await new Promise((resolve) => requestAnimationFrame(resolve))

    const height = Math.ceil(stage.getBoundingClientRect().height)

    inlineStyles(stage, holder)

    const body = new XMLSerializer().serializeToString(stage)
    const font = await codeFontCss()
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject x="0" y="0" width="${width}" height="${height}">` +
      `<div xmlns="http://www.w3.org/1999/xhtml" style="${inherited(screen)}">` +
      `<style>${BASE_RULES}${font}</style>${body}</div>` +
      `</foreignObject></svg>`
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
    const scale = Math.max(width, height) * SCALE > CANVAS_LIMIT ? 1 : SCALE
    const canvas = document.createElement('canvas')

    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)

    const context = canvas.getContext('2d')

    if (!context) throw new Error('нет canvas')

    context.scale(scale, scale)
    context.fillStyle = options.background
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)

    return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
  } finally {
    holder.remove()
  }
}
