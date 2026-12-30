import { settleRealm } from './bridge-realm.ts'
import type { ToCanvas, FromCanvas } from './messages.ts'
import { createPicker } from './picker.ts'

/**
 * Мост холста (ADR 0315): первый скрипт каждой его страницы. Он не защищает от самого холста - скрипт
 * рядом может всё то же, - а даёт прототипу память вместо localStorage и связь с окном: показать на
 * элемент, открыть ссылку в браузере, вернуться на то же место в новой версии.
 */
const PLACE_MS = 120
/** Дольше страницу с тяжёлой картинкой не прячем: пусть дорисовывается на глазах. */
const READY_MS = 1500

const say = (message: FromCanvas) => parent.postMessage(message, '*')

/** Корень холста: мост лежит в нём папкой ниже (BRIDGE_PATH). Узнаётся сразу - потом currentScript пуст. */
const script = document.currentScript
const root = new URL('..', script instanceof HTMLScriptElement ? script.src : location.href).href

const pageOf = (href: string) => (href.startsWith(root) ? href.slice(root.length) : '')
const here = () => pageOf(location.href).split(/[?#]/, 1)[0] ?? ''

const followLinks = () => {
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (event.defaultPrevented || !event.isTrusted || !(link instanceof HTMLAnchorElement)) return
    if (link.href.startsWith(root)) {
      if (!link.target) return
      // Новое окно изнутри холста не открывается: своя же страница встаёт на место этой.
      event.preventDefault()
      location.href = link.href

      return
    }
    // Адрес от корня сайта («/settings») в прототипе никуда не ведёт: на его месте была бы пустота.
    event.preventDefault()
    const isOutside = /^(https?|mailto):/.test(link.href) && link.host !== location.host
    if (isOutside) say({ aw: 'link', href: link.href })
  })
}

const followPlace = () => {
  let telling: ReturnType<typeof setTimeout> | undefined
  const tell = () => {
    clearTimeout(telling)
    telling = setTimeout(
      () => say({ aw: 'place', page: here(), x: scrollX, y: scrollY, hash: location.hash }),
      PLACE_MS,
    )
  }
  addEventListener('scroll', tell, { passive: true })
  addEventListener('hashchange', tell)
}

const toPlace = async ({ x, y, hash }: { x: number; y: number; hash: string }) => {
  if (hash && hash !== location.hash) location.hash = hash
  await document.fonts.ready
  scrollTo({ left: x, top: y, behavior: 'instant' })
}

/** Фокус поля при загрузке хорош в браузере, а здесь рядом чат, и человек в нём, может быть, печатает. */
const keepFocusOut = () => {
  const native = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'focus')
  const focus = native?.value as (this: HTMLElement, options?: FocusOptions) => void
  HTMLElement.prototype.focus = function (options) {
    if (navigator.userActivation.hasBeenActive) focus.call(this, options)
  }
}

const tellReady = () => {
  let isTold = false
  const tell = () => {
    if (isTold) return
    isTold = true
    say({ aw: 'ready', page: here() })
  }
  addEventListener('load', tell)
  document.addEventListener('DOMContentLoaded', () => setTimeout(tell, READY_MS))
}

const talk = () => {
  const picker = createPicker({
    picked: (element) => say({ aw: 'picked', element }),
    off: () => say({ aw: 'pick-off' }),
  })
  addEventListener('message', (event: MessageEvent<ToCanvas>) => {
    if (event.source !== parent) return
    const message = event.data
    if (message.aw === 'place') void toPlace(message)
    else if (message.aw === 'pick') {
      if (message.on) picker.start()
      else picker.stop()
    }
  })
  // Во вкладке браузера чата рядом нет: там поле с фокусом - часть прототипа.
  if (location.protocol === 'aw-page:') keepFocusOut()
  followLinks()
  followPlace()
  tellReady()
}

settleRealm()
// С окном говорит только сам холст: вложенная в него страница и проверка черновика молчат.
if (parent !== window && parent === top) talk()
