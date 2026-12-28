import { nameIt, putIcon, iconButton } from '../runtime/dom.ts'
import { shake } from '../runtime/motion.ts'
import type { Layer } from './state.ts'

/**
 * Ссылка на ветку (ADR 0305): адрес страницы и id ветки после `#`. Так её не видят ни сервер, ни журналы
 * по дороге, а прежняя версия страницы по ней просто открывается с начала.
 */
const MARK = '#c-'

export const threadLink = (address: string, threadId: string) => `${address}${MARK}${threadId}`

/** Какую ветку просит адрес; null - никакую. */
export const threadIn = (hash: string): string | null =>
  /^#c-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.exec(hash)?.[1] ?? null

const COPIED_MS = 1500

/** Кнопка «скопировать ссылку на ветку». Прячется там, где по ссылке ветку никто не увидит. */
export const linkButton = (layer: Layer, threadId: string) => {
  let timer = 0
  const copy = async () => {
    if (!layer.address) return
    try {
      await navigator.clipboard.writeText(threadLink(layer.address, threadId))
    } catch {
      // В буфере осталось прежнее: промолчать - человек отправит кому-то не то.
      shake(node)

      return
    }
    node.classList.add('is-done')
    putIcon(node, 'check', 17)
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      node.classList.remove('is-done')
      putIcon(node, 'link', 16)
    }, COPIED_MS)
  }
  const node = iconButton('link', 'cm-round cm-link', () => void copy(), 16)

  return {
    node,
    update(isPrivate: boolean) {
      node.hidden = !layer.address || isPrivate
      nameIt(node, layer.w.copyLink)
    },
  }
}
