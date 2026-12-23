import '../styles/index.css'

import type { Thread, Message, CommentsHost } from '../comments/thread.ts'
import { kept } from '../runtime/dom.ts'
import { pickLang } from '../runtime/language.ts'
import { mountPage } from '../runtime/mount.ts'
import { fileUrl } from './messages.ts'
import type { PageData } from './messages.ts'

/**
 * Публичная страница. Содержание сервер кладёт прямо в разметку, комментарии идут запросами к нему
 * же. Гость - случайная метка этого браузера: ни входа, ни почты.
 */
const slug = location.pathname.replace(/^\/+|\/+$/g, '')
const POLL = 25_000

const guestKey = () => {
  const known = kept.read('aw-guest')
  if (known && /^[\w-]{20,64}$/.test(known)) return known
  const next = crypto.randomUUID()
  kept.write('aw-guest', next)

  return next
}
const guest = guestKey()

const call = async (method: string, path: string, body?: unknown): Promise<Response> => {
  const answer = await fetch(`/${slug}/${path}`, {
    method,
    headers: {
      'x-guest': guest,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (!answer.ok) throw new Error(`Сервер ответил ${answer.status}`)

  return answer
}

interface Fresh {
  threads: Thread[]
  me: string
  revision: number
}

const words = ({ id, by, text }: Message) => ({ id, by, text })

/** Ветки приходят сами: раз в полминуты, пока вкладка на экране, и сразу, как на неё вернулись. */
const watch = (revision: number, tell: (threads: Thread[]) => void) => {
  let known = revision
  const refresh = async () => {
    if (document.hidden) return
    try {
      const answer = await call('GET', `threads?since=${known}`)
      if (answer.status === 204) return
      const fresh = (await answer.json()) as Fresh
      known = fresh.revision
      tell(fresh.threads)
    } catch {
      /* сеть вернётся - вернутся и комментарии */
    }
  }
  setInterval(() => void refresh(), POLL)
  document.addEventListener('visibilitychange', () => void refresh())
}

const start = async () => {
  const data = JSON.parse(
    document.getElementById('aw-page')?.textContent ?? 'null',
  ) as PageData | null
  if (!data) return
  let host: CommentsHost | null = null
  if (data.canComment) {
    const fresh = (await (await call('GET', 'threads')).json()) as Fresh
    host = {
      me: { uid: fresh.me, name: kept.read('aw-guest-name') ?? '' },
      threads: fresh.threads,
      onThreads: (listener) => watch(fresh.revision, listener),
      add: async ({ id, at, message }) =>
        void (await call('POST', 'threads', { id, at, message: words(message) })),
      reply: async (id, message) =>
        void (await call('POST', `threads/${id}/messages`, words(message))),
      resolve: async (id, resolved) =>
        void (await call('POST', `threads/${id}/resolve`, { resolved })),
      removeMessage: async (id, messageId) =>
        void (await call('DELETE', `threads/${id}/messages/${messageId}`)),
      removeThread: async (id) => void (await call('DELETE', `threads/${id}`)),
      rename: (name) => kept.write('aw-guest-name', name),
    }
  }
  mountPage({
    key: data.key,
    doc: data.doc,
    info: data.info,
    urlOf: (src) => `/${slug}/${fileUrl(src)}`,
    lang: pickLang(),
    comments: host,
    isGuest: true,
    report: async (reason) => void (await call('POST', 'report', { reason })),
  })
}

void start()
