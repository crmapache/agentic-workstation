import '../styles/index.css'

import type { Thread, CommentsHost } from '../comments/thread.ts'
import { mountPage } from '../runtime/mount.ts'
import type { Page } from '../runtime/mount.ts'
import { fileUrl } from './messages.ts'
import type { ToPage, FromPage, CommentAct, IdePageData } from './messages.ts'

/** Страница артефакта внутри IDE. Данные - своим адресом, остальное - сообщениями с окном. */
const tell = (message: FromPage) => parent.postMessage(message, '*')

const calls = new Map<number, (isOk: boolean) => void>()
let count = 0
const ask = (act: CommentAct) =>
  new Promise<void>((done, fail) => {
    const call = ++count
    calls.set(call, (isOk) => (isOk ? done() : fail(new Error('Окно не приняло комментарий'))))
    tell({ aw: 'comment', call, act })
  })

let onThreads: (threads: Thread[]) => void = () => undefined

const commentsOf = ({ me, threads }: IdePageData): CommentsHost => ({
  me,
  threads,
  onThreads: (listener) => {
    onThreads = listener
  },
  add: (thread) => ask({ act: 'add', thread }),
  reply: (threadId, message) => ask({ act: 'reply', threadId, message }),
  resolve: (threadId, resolved) => ask({ act: 'resolve', threadId, resolved }),
  removeMessage: (threadId, messageId) => ask({ act: 'remove-message', threadId, messageId }),
  removeThread: (threadId) => ask({ act: 'remove-thread', threadId }),
  toChat: (threadIds) => tell({ aw: 'to-chat', threadIds }),
  seen: () => tell({ aw: 'seen' }),
})

const listen = (page: Page) => {
  addEventListener('message', (event: MessageEvent<ToPage>) => {
    if (event.source !== parent) return
    const message = event.data
    if (message.aw === 'palette') page.setPalette(message.palette)
    else if (message.aw === 'threads') onThreads(message.threads)
    else if (message.aw === 'open-comments') page.openComments(message.threadId)
    else {
      calls.get(message.call)?.(message.ok)
      calls.delete(message.call)
    }
  })
}

const start = (data: IdePageData) => {
  if (new URLSearchParams(location.search).has('still'))
    document.documentElement.classList.add('is-still')
  const page = mountPage({
    key: data.key,
    doc: data.doc,
    info: data.info,
    urlOf: fileUrl,
    lang: data.lang,
    comments: data.canComment ? commentsOf(data) : null,
    isCommentsOpen: data.isCommentsOpen || undefined,
    isGuest: false,
    openLink: (href) => tell({ aw: 'link', href }),
    saveFile: (href, name) =>
      tell({ aw: 'save-file', src: `asset:${href.split('/').at(-1) ?? ''}`, name }),
  })
  listen(page)
  tell({ aw: 'ready' })
}

const answer = await fetch('page.json')
if (answer.ok) start((await answer.json()) as IdePageData)
else tell({ aw: 'missing' })
