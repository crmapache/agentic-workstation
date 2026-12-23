import type { Thread, Message } from '@agentic-workstation/artifact-kit/comments/thread'
import { OWNER, NAME_MAX, TEXT_MAX } from '@agentic-workstation/artifact-kit/comments/thread'
import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'

import type { ArtifactBook } from './artifact-records'
import { noteOf } from './artifact-records'

/**
 * Заметки автора к своей странице (ADR 0278): ветки, которых никто больше не видит. Лежат в книге и
 * ездят между его компьютерами шифром, как сама страница.
 */
const withoutWords = ({ id, uid, by, time }: Message): Message => ({
  id,
  uid,
  by,
  time,
  text: '',
  gone: true,
})

/** Слова автора: метка всегда его, время - наше, длина - по схеме кита. */
export const ownMessage = (message: Message, by: string, now: number): Message => ({
  id: message.id,
  uid: OWNER,
  by: by.slice(0, NAME_MAX),
  time: now,
  text: message.text.slice(0, TEXT_MAX),
})

/** Действие над ветками списком: одно и то же для заметок здесь и веток, прочитанных с сервера. */
export const applyAct = (threads: readonly Thread[], act: CommentAct): Thread[] => {
  const edit = (id: string, change: (thread: Thread) => Thread) =>
    threads.map((thread) => (thread.id === id ? change(thread) : thread))
  switch (act.act) {
    case 'add':
      return [...threads, { id: act.thread.id, at: act.thread.at, messages: [act.thread.message] }]
    case 'reply':
      return edit(act.threadId, (thread) => ({
        ...thread,
        messages: [...thread.messages, act.message],
      }))
    case 'resolve':
      return edit(act.threadId, (thread) => ({ ...thread, resolved: act.resolved }))
    case 'remove-message':
      return edit(act.threadId, (thread) => ({
        ...thread,
        messages: thread.messages.map((one) =>
          one.id === act.messageId ? withoutWords(one) : one,
        ),
      }))
    case 'remove-thread':
      return threads.filter((thread) => thread.id !== act.threadId)
  }
}

export const threadIdOf = (act: CommentAct): string =>
  act.act === 'add' ? act.thread.id : act.threadId

/** Сколько байт ветки остаётся заметкой: запись облака - до 96 КиБ шифром, с запасом на поля. */
const KEPT_BYTES = 48 * 1024

/** Последние сообщения, которые помещаются в запись; хотя бы одно. */
const lastThatFit = (messages: readonly Message[]): Message[] => {
  let bytes = 0
  const from = messages.findLastIndex((message) => {
    bytes += Buffer.byteLength(JSON.stringify(message))

    return bytes > KEPT_BYTES
  })

  return messages.slice(Math.min(from + 1, messages.length - 1))
}

export class ArtifactNotes {
  constructor(private readonly book: ArtifactBook) {}

  has(threadId: string): boolean {
    return noteOf(this.book.get(threadId)) !== null
  }

  /**
   * Ветки закрытой страницы - заметками автора: копия на сервере стирается вместе с ними, а слова
   * гостей нужны ему и потом. Очень длинная ветка держит последние сообщения: запись облака не резиновая.
   */
  keep(artifact: string, threads: readonly Thread[]): void {
    for (const { id, at, messages, resolved } of threads) {
      if (this.book.get(id) || messages.every((message) => message.gone)) continue
      this.book.create(
        'artnote',
        {
          artifact,
          at,
          messages: lastThatFit(messages),
          resolved: resolved ?? false,
          deleted: false,
        },
        { id, silent: true },
      )
    }
    this.book.commit()
  }

  act(artifact: string, act: CommentAct): void {
    if (act.act === 'add') {
      const { id, at, message } = act.thread
      this.book.create(
        'artnote',
        { artifact, at, messages: [message], resolved: false, deleted: false },
        { id },
      )

      return
    }
    const note = noteOf(this.book.get(act.threadId))
    if (!note || note.artifact !== artifact) throw new Error('Такой ветки нет')
    const [next] = applyAct([note], act)
    this.book.write(
      act.threadId,
      next
        ? { messages: next.messages, resolved: next.resolved ?? false }
        : { deleted: true, messages: [] },
    )
  }
}
