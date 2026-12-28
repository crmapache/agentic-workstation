import type { Thread, CommentsHost } from '../comments/thread.ts'
import { OWNER } from '../comments/thread.ts'

/** Гость витрины: в примерах у него уже есть ветка с ответом. */
export const DEMO_GUEST = 'guest-1'

/** Комментарии витрины: живут в этой вкладке браузера, сети и сервера нет. */
export const localComments = (
  key: string,
  isOwner: boolean,
  first: Thread[] = [],
): CommentsHost => {
  const place = `aw-demo:${key}`
  let threads = JSON.parse(localStorage.getItem(place) ?? 'null') as Thread[] | null
  threads ??= first
  let tell: (threads: Thread[]) => void = () => undefined
  const save = (next: Thread[]) => {
    threads = next
    localStorage.setItem(place, JSON.stringify(next))
    tell(next)

    return Promise.resolve()
  }
  const edit = (id: string, change: (thread: Thread) => Thread) =>
    save((threads ?? []).map((one) => (one.id === id ? change(one) : one)))

  return {
    me: isOwner ? { uid: OWNER, name: 'Max' } : { uid: DEMO_GUEST, name: '' },
    threads,
    onThreads: (listener) => {
      tell = listener
      // Соседняя вкладка витрины - как второй гость.
      addEventListener('storage', (event) => {
        if (event.key !== place) return
        threads = JSON.parse(event.newValue ?? '[]') as Thread[]
        listener(threads)
      })
    },
    add: ({ id, at, message }) => save([...(threads ?? []), { id, at, messages: [message] }]),
    reply: (id, message) => edit(id, (one) => ({ ...one, messages: [...one.messages, message] })),
    resolve: (id, isResolved) => edit(id, (one) => ({ ...one, resolved: isResolved })),
    removeMessage: (id, messageId) =>
      edit(id, (one) => ({
        ...one,
        messages: one.messages.map((m) =>
          m.id === messageId ? { ...m, text: '', gone: true } : m,
        ),
      })),
    removeThread: (id) => save((threads ?? []).filter((one) => one.id !== id)),
    ...(isOwner ? { toChat: (ids: string[]) => console.info('to chat', ids) } : {}),
  }
}
