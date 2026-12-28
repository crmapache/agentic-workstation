import { kept } from '../runtime/dom.ts'
import type { Layer } from './state.ts'
import type { Thread, Message } from './thread.ts'

/**
 * Новые ответы гостю (ADR 0305). Уведомить его нечем - ни почты, ни входа у него нет, - поэтому страница
 * сама показывает, что изменилось, пока его не было. Автору о новых словах говорит IDE.
 */

/**
 * Ответы в ветке гостя после его последних слов и после того, что он уже видел. Считается по порядку
 * сообщений, а не по времени: часы гостя и сервера расходятся. Ветки, где он не писал, его не зовут.
 */
export const freshIn = (messages: readonly Message[], me: string, seen?: string): Message[] => {
  const own = messages.findLastIndex((one) => one.uid === me)
  if (own < 0) return []
  const known = messages.findIndex((one) => one.id === seen)

  return messages.slice(Math.max(own, known) + 1).filter((one) => !one.gone)
}

export interface Fresh {
  /** Ветки с ответом, которого гость ещё не видел. */
  threads(): Thread[]
  /** Стоит ли у слов «новое»: метка живёт, пока открыта страница, и уходит, когда гость ответил. */
  isNew(thread: Thread, message: Message): boolean
  /** Ждать, пока слова покажутся на экране: тогда они прочитаны. Зовётся на каждой перерисовке. */
  watch(head: HTMLElement, thread: Thread, message: Message): void
}

const NOTHING: Fresh = { threads: () => [], isNew: () => false, watch: () => undefined }

/** Последнее виденное сообщение каждой ветки - только в этом браузере. */
const memory = (key: string) => {
  const place = `aw-seen:${key}`
  const read = (): Record<string, string> => {
    try {
      return (JSON.parse(kept.read(place) ?? '{}') ?? {}) as Record<string, string>
    } catch {
      return {}
    }
  }

  return { read, write: (seen: Record<string, string>) => kept.write(place, JSON.stringify(seen)) }
}

export const freshOf = (layer: Layer, key: string): Fresh => {
  if (layer.isOwner) return NOTHING
  const { uid } = layer.host.me
  const store = memory(key)
  let seen = store.read()
  const marked = new Set<string>()
  const heads = new Map<Element, { thread: string; message: string }>()
  const waiting = (thread: Thread) => freshIn(thread.messages, uid, seen[thread.id])

  const read = (threadId: string, messageId: string) => {
    const thread = layer.threads.find((one) => one.id === threadId)
    if (!thread || !waiting(thread).some((one) => one.id === messageId)) return false
    // Удалённые ветки память не держит.
    const alive = Object.entries(seen).filter(([id]) => layer.threads.some((one) => one.id === id))
    seen = { ...Object.fromEntries(alive), [threadId]: messageId }

    return true
  }

  const eye = new IntersectionObserver(
    (entries) => {
      let isRead = false
      for (const { target, isIntersecting } of entries) {
        const head = heads.get(target)
        // Соседняя вкладка панели лежит под открытой: место у неё есть, а на экране её нет.
        if (!head || !isIntersecting || !target.checkVisibility({ visibilityProperty: true }))
          continue
        eye.unobserve(target)
        heads.delete(target)
        isRead = read(head.thread, head.message) || isRead
      }
      if (!isRead) return
      store.write(seen)
      layer.draw()
    },
    { threshold: 0.6 },
  )

  return {
    threads: () => layer.threads.filter((one) => waiting(one).length > 0),
    isNew: (thread, message) =>
      marked.has(message.id) && freshIn(thread.messages, uid).some((one) => one.id === message.id),
    watch(head, thread, message) {
      const isWaiting = waiting(thread).some((one) => one.id === message.id)
      // Наблюдатель говорит только о переменах: открытая вкладка панели просит взглянуть заново.
      if (heads.delete(head)) eye.unobserve(head)
      if (!isWaiting) return
      marked.add(message.id)
      heads.set(head, { thread: thread.id, message: message.id })
      eye.observe(head)
    },
  }
}
