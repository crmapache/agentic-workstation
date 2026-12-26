import { randomInt } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

import { FILE_PART_BYTES } from '@agentic-workstation/cloud-protocol/api'
import type {
  PublishRequest,
  PublishResponse,
  PageThreadsResponse,
} from '@agentic-workstation/cloud-protocol/pages-api'
import {
  pageFileId,
  MAX_PAGE_BYTES,
  MAX_ACCOUNT_PAGES,
} from '@agentic-workstation/cloud-protocol/pages-api'
import type { Message } from '@agentic-workstation/artifact-kit/comments/thread'
import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'
import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'
import { checkDocument } from '@agentic-workstation/artifact-kit/schema/check'
import type { Asset, ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { plainText } from '@agentic-workstation/artifact-kit/schema/plain'

import { ByteCache } from './byte-cache.ts'
import type { Row } from './db.ts'
import { num } from './db.ts'
import { PageThreads } from './page-threads.ts'
import type { Actor } from './page-threads.ts'
import type { Parts } from './parts.ts'
import { Refusal } from './replies.ts'
import type { Space } from './space.ts'

/** Жалоб на страницу хранится столько: дальше новые ничего не добавляют. */
const MAX_REPORTS = 100
const WORDS_CACHE_BYTES = 32 * 1024 * 1024
/** Сколько слов отдаётся автору за раз: страниц у него сотни, остальное - следующим запросом. */
const NEWS_BYTES = 4 * 1024 * 1024

/** Знаки имени без похожих друг на друга: ссылку диктуют и переписывают. */
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const KEY_LENGTH = 14

const newKey = () =>
  Array.from({ length: KEY_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

/** Что о странице знает сервер, кроме самого содержания. */
export type PublicPage = {
  key: string
  account: string
  title: string
  info: { palette: string; day: string; project?: string | undefined }
  files: Record<string, Asset>
  /** Часть с содержанием; null - страницу ещё не дослали. */
  doc: string | null
  owner: string
  guests: boolean
  updatedAt: number
}

/** Действие гостя или автора над комментарием - одинаковое для обоих. */
export type PageAct = CommentAct

/**
 * Публичные страницы (ADR 0279). Содержание и файлы лежат частями аккаунта (parts.ts) - открыто, в
 * отличие от всего остального в облаке: место, копия в бакете и уборка у них общие с прочими
 * файлами. Новая версия встаёт целиком: пока не дошёл последний файл, по ссылке открывается прежняя.
 */
export class Pages {
  readonly threads: PageThreads
  private readonly db: DatabaseSync
  private readonly parts: Parts
  private readonly space: Space
  private readonly now: () => number
  /** Комментарии страницы готовым JSON: их перечитывает каждый гость на каждую перемену. */
  private readonly words = new ByteCache<{ bytes: number; json: Buffer }>(WORDS_CACHE_BYTES)

  constructor(db: DatabaseSync, parts: Parts, space: Space, now = Date.now) {
    this.db = db
    this.parts = parts
    this.space = space
    this.now = now
    this.threads = new PageThreads(db, now)
  }

  publish(account: string, request: PublishRequest): PublishResponse {
    const checked = checkDocument(request.doc, 'stored')
    if (!checked.ok) throw new Refusal('bad-request', `doc: ${checked.problems[0] ?? 'invalid'}`)
    const bytes = Buffer.from(JSON.stringify(checked.doc))
    if (bytes.length > MAX_PAGE_BYTES) throw new Refusal('too-large', 'The page is too large.')

    const key = request.key ?? this.open(account, request.owner)
    const page = this.own(account, key)
    const files = checked.doc.assets ?? {}
    const missing = Object.entries(files).flatMap(([src, asset]) =>
      this.parts.isWhole(account, pageFileId(key, src), asset.size) ? [] : [src],
    )
    if (missing.length > 0) return { key, published: false, missing }

    // Содержание - новой частью: прежнюю в эту секунду может читать гость.
    const doc = `p${key}_page${this.now().toString(36)}.0`
    this.parts.put(account, doc, bytes, 'artifacts')
    this.db
      .prepare(
        'UPDATE pages SET title = ?, info = ?, files = ?, doc = ?, owner = ?, guests = ?, updated_at = ? WHERE key = ?',
      )
      .run(
        plainText(checked.doc.title),
        JSON.stringify({ palette: request.palette, day: request.day, project: request.project }),
        JSON.stringify(files),
        doc,
        request.owner,
        request.guests ? 1 : 0,
        this.now(),
        key,
      )
    this.sweep(page, key, files, doc)

    return { key, published: true, missing: [] }
  }

  /** Закрыть ссылку: страница, её файлы и комментарии уходят совсем. */
  remove(account: string, key: string) {
    const row = this.row(key)
    if (!row) return
    // Промолчать значило бы «закрыта», а чужая страница так и открывалась бы по ссылке.
    this.own(account, key)
    this.space.count(account, -num(row, 'words'))
    this.db.prepare('DELETE FROM pages WHERE key = ?').run(key)
    this.parts.remove(account, this.parts.idsWith(account, `p${key}_`))
    this.touch(account)
  }

  /** Страница для гостя: закрытой, недосланной и заблокированной нет. */
  find(key: string): PublicPage | null {
    const row = this.row(key)
    if (!row || num(row, 'blocked') === 1 || row['doc'] === null) return null

    return pageOf(row)
  }

  async docOf(page: PublicPage): Promise<ArtifactDoc | null> {
    const bytes = page.doc && (await this.parts.get(page.account, page.doc))

    return bytes ? (JSON.parse(bytes.toString('utf8')) as ArtifactDoc) : null
  }

  /** Кусок файла страницы: части по 1 МиБ, гость просит с любого места. */
  filePart(page: PublicPage, src: string, index: number): Promise<Buffer | null> {
    return this.parts.get(page.account, `${pageFileId(page.key, src)}.${index}`)
  }

  /** Действие над комментарием; ветки перечитают и автор, и гости. */
  act(page: PublicPage, actor: Actor, act: PageAct) {
    this.transaction(() => {
      const { key } = page
      // Слова гостей лежат в месте автора, как и сама страница: полный аккаунт новых не принимает.
      const said = saidIn(act)
      if (said) this.space.check(page.account, 'parts', weightIn(said.text))
      if (act.act === 'add') {
        this.threads.add(key, actor, act.thread.id, act.thread.at, act.thread.message)
      } else if (act.act === 'reply') this.threads.reply(key, actor, act.threadId, act.message)
      else if (act.act === 'resolve') this.threads.resolve(key, actor, act.threadId, act.resolved)
      else if (act.act === 'remove-message')
        this.threads.removeMessage(key, actor, act.threadId, act.messageId)
      else this.threads.removeThread(key, actor, act.threadId)
      const revision = this.touch(page.account)
      const words = this.threads.weightOf(key)
      this.space.count(page.account, words - num(this.row(key), 'words'))
      this.db
        .prepare('UPDATE pages SET threads_rev = ?, words = ? WHERE key = ?')
        .run(revision, words, key)
    })
  }

  /** Действие автора. Слова его ИИ подписаны именем ИИ, а не автора: его прислала IDE. */
  actAsOwner(account: string, key: string, act: PageAct) {
    const row = this.own(account, key)
    const { ai, by } = saidIn(act) ?? {}
    const name = ai && by ? by : String(row['owner'])
    this.act(pageOf(row), { uid: OWNER, name, ai }, act)
  }

  /** Счётчик комментариев страницы: гость просит только новое. */
  revisionOf(key: string): number {
    return num(this.row(key), 'threads_rev')
  }

  /** Счётчик комментариев всех страниц аккаунта. */
  accountRevision(account: string): number {
    return num(
      this.db.prepare('SELECT pages_rev FROM accounts WHERE key = ?').get(account),
      'pages_rev',
    )
  }

  /** Ветки страницы готовым JSON: собираются один раз на перемену, сколько бы гостей ни спросило. */
  threadsJson(key: string): Buffer {
    const stamp = String(this.revisionOf(key))
    const known = this.words.find(key, stamp)
    if (known) return known.json
    const json = Buffer.from(JSON.stringify(this.threads.list(key)))

    return this.words.put(key, stamp, { bytes: json.length, json }).json
  }

  /** Что нового в комментариях аккаунта; more - не поместилось, спросить дальше с этого счётчика. */
  changedSince(account: string, since: number): PageThreadsResponse {
    const rows = this.db
      .prepare(
        'SELECT key, words, threads_rev FROM pages WHERE account = ? AND threads_rev > ? ORDER BY threads_rev',
      )
      .all(account, since) as Row[]
    const taken: Row[] = []
    let bytes = 0
    for (const row of rows) {
      if (taken.length > 0 && bytes + num(row, 'words') > NEWS_BYTES) break
      taken.push(row)
      bytes += num(row, 'words')
    }
    const more = taken.length < rows.length

    return {
      revision: more ? num(taken.at(-1), 'threads_rev') : this.accountRevision(account),
      pages: taken.map((row) => ({
        key: String(row['key']),
        threads: this.threads.list(String(row['key'])),
      })),
      ...(more && { more }),
    }
  }

  report(key: string, reason: string) {
    const held = this.db
      .prepare('SELECT COUNT(*) AS count FROM page_reports WHERE page = ?')
      .get(key)
    if (num(held, 'count') >= MAX_REPORTS) return

    this.db
      .prepare('INSERT INTO page_reports (page, reason, created_at) VALUES (?, ?, ?)')
      .run(key, reason, this.now())
  }

  /** Страницы удаляемого аккаунта; их части убирает Parts вместе с прочими. */
  forget(account: string) {
    this.db.prepare('DELETE FROM pages WHERE account = ?').run(account)
  }

  private open(account: string, owner: string): string {
    const count = this.db
      .prepare('SELECT COUNT(*) AS count FROM pages WHERE account = ?')
      .get(account)
    if (num(count, 'count') >= MAX_ACCOUNT_PAGES)
      throw new Refusal('records-full', 'This account has too many public pages.')
    const key = newKey()
    this.db
      .prepare(
        'INSERT INTO pages (key, account, owner, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(key, account, owner, this.now(), this.now())

    return key
  }

  private row(key: string): Row | undefined {
    return this.db.prepare('SELECT * FROM pages WHERE key = ?').get(key)
  }

  private own(account: string, key: string): Row {
    const row = this.row(key)
    if (!row) throw new Refusal('not-found', 'No such page.')
    if (row['account'] !== account)
      throw new Refusal('other-account', 'This page was opened from another account.')

    return row
  }

  /** Части, которых в новой версии нет: прежнее содержание и картинки, ушедшие со страницы. */
  private sweep(before: Row, key: string, files: Record<string, Asset>, doc: string) {
    const kept = new Set(Object.keys(files).map((src) => pageFileId(key, src)))
    const account = String(before['account'])
    const old = this.parts
      .idsWith(account, `p${key}_`)
      .filter((id) => id !== doc && !kept.has(id.slice(0, id.lastIndexOf('.'))))
    this.parts.remove(account, old)
  }

  private touch(account: string): number {
    this.db.prepare('UPDATE accounts SET pages_rev = pages_rev + 1 WHERE key = ?').run(account)

    return this.accountRevision(account)
  }

  private transaction(work: () => void) {
    this.db.exec('BEGIN IMMEDIATE')

    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')

      throw error
    }
  }
}

const pageOf = (row: Row): PublicPage => ({
  key: String(row['key']),
  account: String(row['account']),
  title: String(row['title']),
  info: JSON.parse(
    String(row['info']) || '{"palette":"lavender","day":"2026-01-01"}',
  ) as PublicPage['info'],
  files: JSON.parse(String(row['files'])) as Record<string, Asset>,
  doc: typeof row['doc'] === 'string' ? row['doc'] : null,
  owner: String(row['owner']),
  guests: num(row, 'guests') === 1,
  updatedAt: num(row, 'updated_at'),
})

/** Новые слова действия; остальные действия слов не несут. */
const saidIn = (act: PageAct): Message | null => {
  if (act.act === 'add') return act.thread.message

  return act.act === 'reply' ? act.message : null
}

/** Сколько прибавит сообщение: точный вес считается после записи. */
const weightIn = (text: string): number => Buffer.byteLength(text) + 400

export const PART_BYTES = FILE_PART_BYTES
