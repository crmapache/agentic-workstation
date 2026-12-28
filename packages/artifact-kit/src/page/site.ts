import '../styles/index.css'

import { threadIn } from '../comments/link.ts'
import type { Thread, Message, CommentsHost } from '../comments/thread.ts'
import { kept } from '../runtime/dom.ts'
import { pickLang } from '../runtime/language.ts'
import { mountPage } from '../runtime/mount.ts'
import type { Page } from '../runtime/mount.ts'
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

/**
 * Ветки приходят сами: раз в полминуты, пока вкладка на экране, и сразу, как на неё вернулись. Отдаёт
 * «спросить сейчас».
 */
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

  return refresh
}

/** Ветка из адреса. Сам адрес возвращается к голому: та же ссылка сработает и второй раз. */
const askedThread = (): string | null => {
  const id = threadIn(location.hash)
  if (id) history.replaceState(history.state, '', location.pathname + location.search)

  return id
}

/** Гость пришёл по ссылке на ветку (ADR 0305) - сразу или на уже открытой странице. */
const followLinks = async (page: Page, asked: string | null, refresh: () => Promise<void>) => {
  addEventListener('hashchange', () => {
    const id = askedThread()
    // Ответ мог прийти позже, чем открыли страницу: сначала свежие слова.
    if (id) void refresh().then(() => page.openComments(id))
  })
  // Место ветки - по готовой раскладке: по чужим буквам прокрутка уехала бы на глазах.
  await page.settled
  if (asked) page.openComments(asked)
}

const start = async () => {
  const data = JSON.parse(
    document.getElementById('aw-page')?.textContent ?? 'null',
  ) as PageData | null
  if (!data) return
  let host: CommentsHost | null = null
  let refresh = () => Promise.resolve()
  let asked: string | null = null
  if (data.canComment) {
    const fresh = (await (await call('GET', 'threads')).json()) as Fresh
    const id = askedThread()
    // Ветку могли удалить: тогда по ссылке открывается просто страница, а не пустая панель.
    if (fresh.threads.some((one) => one.id === id)) asked = id
    host = {
      me: { uid: fresh.me, name: kept.read('aw-guest-name') ?? '' },
      threads: fresh.threads,
      onThreads: (listener) => {
        refresh = watch(fresh.revision, listener)
      },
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
  const page = mountPage({
    key: data.key,
    doc: data.doc,
    info: data.info,
    urlOf: (src) => `/${slug}/${fileUrl(src)}`,
    lang: pickLang(),
    comments: host,
    isCommentsOpen: asked ? true : undefined,
    address: `${location.origin}/${slug}`,
    isGuest: true,
    report: async (reason) => void (await call('POST', 'report', { reason })),
  })
  if (host) await followLinks(page, asked, () => refresh())
}

void start()
