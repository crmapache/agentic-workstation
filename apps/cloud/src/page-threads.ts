import type { DatabaseSync } from 'node:sqlite'

import type { Thread, Message } from '@agentic-workstation/artifact-kit/comments/thread'
import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'

import type { Row } from './db.ts'
import { num } from './db.ts'
import { Refusal } from './replies.ts'

/** Пределы одной страницы: обсуждение живых людей в них помещается, свалка - нет. */
const MAX_THREADS = 300
const MAX_MESSAGES = 2000
/** Все слова страницы вместе: столько весит и ответ, который гость перечитывает на каждую перемену. */
const MAX_WORDS_BYTES = 1024 * 1024
/** Открытых веток одного гостя: дальше пусть отвечает в своих. */
const MAX_OWN_THREADS = 30
/** Столько занимает сообщение кроме самих слов: метки, время, строка базы. */
const MESSAGE_BYTES = 200

/**
 * Кто действует: метка в комментариях. Автору можно всё, гостю - только своё. ai - слова автора написал
 * его ИИ (ADR 0291): имя тогда его, а права авторские.
 */
export type Actor = { uid: string; name: string; ai?: string | undefined }

const isOwner = (actor: Actor) => actor.uid === OWNER

const messageOf = (row: Row): Message => ({
  id: String(row['id']),
  uid: String(row['uid']),
  by: String(row['name']),
  ...(typeof row['ai'] === 'string' && { ai: row['ai'] }),
  time: num(row, 'created_at'),
  text: String(row['text']),
  ...(num(row, 'gone') === 1 && { gone: true }),
})

/**
 * Комментарии публичных страниц (ADR 0279): ветки, привязанные к словам или блоку. Счётчик веток - на
 * аккаунт: по нему автор узнаёт, что появилось новое, а гость - что страницу пора перечитать.
 */
export class PageThreads {
  private readonly db: DatabaseSync
  private readonly now: () => number

  constructor(db: DatabaseSync, now = Date.now) {
    this.db = db
    this.now = now
  }

  list(page: string): Thread[] {
    const messages = this.db
      .prepare('SELECT * FROM page_messages WHERE page = ? ORDER BY created_at, rowid')
      .all(page) as Row[]
    const byThread = new Map<string, Row[]>()
    for (const row of messages) {
      const thread = String(row['thread'])
      byThread.set(thread, [...(byThread.get(thread) ?? []), row])
    }

    return (
      this.db
        .prepare('SELECT * FROM page_threads WHERE page = ? ORDER BY created_at, rowid')
        .all(page) as Row[]
    ).map((row) => ({
      id: String(row['id']),
      at: JSON.parse(String(row['place'])) as Thread['at'],
      resolved: num(row, 'resolved') === 1,
      messages: (byThread.get(String(row['id'])) ?? []).map(messageOf),
    }))
  }

  add(
    page: string,
    actor: Actor,
    id: string,
    place: Thread['at'],
    message: { id: string; text: string },
  ) {
    if (this.count('page_threads', page) >= MAX_THREADS)
      throw new Refusal('too-large', 'This page has too many threads.')
    if (this.threadOf(page, id)) throw new Refusal('bad-request', 'This thread is here already.')
    if (!isOwner(actor) && this.openedBy(page, actor.uid) >= MAX_OWN_THREADS)
      throw new Refusal('too-large', 'You have many open threads here: answer in them.')

    this.db
      .prepare('INSERT INTO page_threads (page, id, place, created_at) VALUES (?, ?, ?, ?)')
      .run(page, id, JSON.stringify(place), this.now())
    this.say(page, actor, id, message)
  }

  reply(page: string, actor: Actor, thread: string, message: { id: string; text: string }) {
    if (!this.threadOf(page, thread)) throw new Refusal('not-found', 'No such thread.')
    this.say(page, actor, thread, message)
  }

  /** Решить ветку может автор страницы и тот, кто её начал. */
  resolve(page: string, actor: Actor, thread: string, resolved: boolean) {
    this.ownThread(page, actor, thread)
    this.db
      .prepare('UPDATE page_threads SET resolved = ? WHERE page = ? AND id = ?')
      .run(resolved ? 1 : 0, page, thread)
  }

  /** Убрать сообщение: последнее живое уносит с собой и ветку, иначе в ней остаётся пустое место. */
  removeMessage(page: string, actor: Actor, thread: string, message: string) {
    const row = this.db
      .prepare('SELECT uid FROM page_messages WHERE page = ? AND thread = ? AND id = ?')
      .get(page, thread, message) as Row | undefined
    if (!row) throw new Refusal('not-found', 'No such message.')
    if (!isOwner(actor) && row['uid'] !== actor.uid)
      throw new Refusal('not-found', 'This message is not yours.')

    this.db
      .prepare("UPDATE page_messages SET gone = 1, text = '' WHERE page = ? AND id = ?")
      .run(page, message)
    const alive = this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM page_messages WHERE page = ? AND thread = ? AND gone = 0',
      )
      .get(page, thread) as Row
    if (num(alive, 'count') === 0) this.drop(page, thread)
  }

  /** Убрать ветку целиком: автор - любую, гость - ту, где кроме него никто не писал. */
  removeThread(page: string, actor: Actor, thread: string) {
    const others = this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM page_messages WHERE page = ? AND thread = ? AND uid != ?',
      )
      .get(page, thread, actor.uid) as Row
    this.ownThread(page, actor, thread)
    if (!isOwner(actor) && num(others, 'count') > 0)
      throw new Refusal('not-found', 'Other people wrote in this thread.')
    this.drop(page, thread)
  }

  /** Сколько весят слова страницы сейчас: столько места они занимают у автора. */
  weightOf(page: string): number {
    const messages = this.db
      .prepare(
        'SELECT COALESCE(SUM(LENGTH(CAST(text AS BLOB)) + LENGTH(CAST(name AS BLOB)) + ?), 0) AS bytes FROM page_messages WHERE page = ?',
      )
      .get(MESSAGE_BYTES, page)
    const places = this.db
      .prepare(
        'SELECT COALESCE(SUM(LENGTH(CAST(place AS BLOB))), 0) AS bytes FROM page_threads WHERE page = ?',
      )
      .get(page)

    return num(messages, 'bytes') + num(places, 'bytes')
  }

  private openedBy(page: string, uid: string): number {
    return num(
      this.db
        .prepare(
          'SELECT COUNT(*) AS count FROM page_threads AS t WHERE t.page = ? AND t.resolved = 0 AND (SELECT m.uid FROM page_messages AS m WHERE m.page = t.page AND m.thread = t.id ORDER BY m.created_at, m.rowid LIMIT 1) = ?',
        )
        .get(page, uid),
      'count',
    )
  }

  private say(page: string, actor: Actor, thread: string, message: { id: string; text: string }) {
    if (this.count('page_messages', page) >= MAX_MESSAGES)
      throw new Refusal('too-large', 'This page has too many comments.')
    if (this.weightOf(page) + Buffer.byteLength(message.text) > MAX_WORDS_BYTES)
      throw new Refusal('too-large', 'This page has too many comments.')

    this.db
      .prepare(
        'INSERT INTO page_messages (page, thread, id, uid, name, ai, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        page,
        thread,
        message.id,
        actor.uid,
        actor.name,
        actor.ai ?? null,
        message.text,
        this.now(),
      )
  }

  private drop(page: string, thread: string) {
    this.db.prepare('DELETE FROM page_threads WHERE page = ? AND id = ?').run(page, thread)
  }

  private threadOf(page: string, id: string): Row | undefined {
    return this.db.prepare('SELECT * FROM page_threads WHERE page = ? AND id = ?').get(page, id)
  }

  private ownThread(page: string, actor: Actor, thread: string) {
    if (!this.threadOf(page, thread)) throw new Refusal('not-found', 'No such thread.')
    if (isOwner(actor)) return
    const first = this.db
      .prepare(
        'SELECT uid FROM page_messages WHERE page = ? AND thread = ? ORDER BY created_at, rowid LIMIT 1',
      )
      .get(page, thread) as Row | undefined
    if (first?.['uid'] !== actor.uid) throw new Refusal('not-found', 'This thread is not yours.')
  }

  private count(table: 'page_threads' | 'page_messages', page: string): number {
    return num(
      this.db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE page = ?`).get(page),
      'count',
    )
  }
}
