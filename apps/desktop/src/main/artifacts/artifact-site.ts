import { readFile } from 'node:fs/promises'

import type { ArtifactAccess, ArtifactShareOutcome } from '@shared/artifacts'
import { isRecord } from '@shared/records'

import { CANVAS_KIND, isCanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { Thread, Message } from '@agentic-workstation/artifact-kit/comments/thread'
import { sideOf } from '@agentic-workstation/artifact-kit/comments/thread'
import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'

import { CloudFault } from '../cloud/cloud-client'
import type { CloudPages } from '../cloud/cloud-pages'
import type { JsonFile } from '../storage/json-file'
import type { ArtifactContents } from './artifact-contents'
import { dayOf } from './artifact-page-data'
import type { ArtifactRow } from './artifact-records'
import type { ArtifactSite, ArtifactService } from './artifact-service'
import { applyAct } from './artifact-threads'

/** Пачка правок подряд (агент сохраняет, человек меняет цвет) - одной публикацией. */
const PUBLISH_DELAY_MS = 400
const RETRY_MS = 60_000
/** Кругов «чего не хватает - дослать»: второй - на случай, если сервер успел убрать недосланное. */
const ROUNDS = 3

/** Что о публичной стороне помнит этот компьютер. */
export type StoredSite = {
  /** Аккаунт, к которому относятся ветки и счётчик. */
  account: string | null
  revision: number
  /** Ветки по имени страницы: видны и без сети. */
  threads: Record<string, Thread[]>
  /** Артефакты, чью копию ещё надо обновить, и страницы, которые надо закрыть. */
  pending: string[]
  closing: string[]
}

export type GuestWords = { id: string; title: string; message: Message; count: number }

export type SiteSetup = {
  service: ArtifactService
  contents: Pick<ArtifactContents, 'asset' | 'read'>
  file: JsonFile<StoredSite>
  pages: () => CloudPages | null
  /** Аккаунт облака, к которому относится книга; null - облака ещё не было. */
  account: () => string | null
  /** Вошёл ли человек по почте: без неё сервер страниц не открывает. */
  hasEmail: () => boolean
  onChange: () => void
  /** Гость написал новое: одно уведомление на страницу, сколько бы слов ни пришло. */
  onGuestWords: (words: GuestWords) => void
}

const EMPTY: StoredSite = { account: null, revision: 0, threads: {}, pending: [], closing: [] }

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : []

const storedOf = (raw: unknown): StoredSite =>
  isRecord(raw)
    ? {
        account: typeof raw['account'] === 'string' ? raw['account'] : null,
        revision: typeof raw['revision'] === 'number' ? raw['revision'] : 0,
        threads: isRecord(raw['threads']) ? (raw['threads'] as Record<string, Thread[]>) : {},
        pending: strings(raw['pending']),
        closing: strings(raw['closing']),
      }
    : { ...EMPTY }

const guestWordsIn = (threads: readonly Thread[]): Message[] =>
  threads.flatMap((thread) => thread.messages.filter((one) => sideOf(one) === 'guest' && !one.gone))

/** Чем кончилась отправка: открыта под этим именем; байтов нет и здесь; имени на сервере больше нет. */
type Published = { kind: 'open'; key: string } | { kind: 'noBytes' } | { kind: 'gone' }

const NO_BYTES: Published = { kind: 'noBytes' }

const isForeign = (error: unknown): boolean =>
  error instanceof CloudFault && error.code === 'other-account'

/**
 * Публичная сторона артефактов (ADR 0279): копия страницы на сервере, доступ и ветки гостей. Правки
 * уходят туда сами, пока страница открыта всем; без сети - позже, список переживает перезапуск.
 */
export class ArtifactSiteDesk implements ArtifactSite {
  private readonly waiting = new Set<string>()
  /** Закрываемые ссылки другого аккаунта: ждут, пока в него войдут снова. */
  private readonly foreign = new Set<string>()
  private isSynced = false
  private staleSince = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private working: Promise<void> = Promise.resolve()

  private constructor(
    private readonly setup: SiteSetup,
    private readonly stored: StoredSite,
  ) {
    for (const id of stored.pending) this.waiting.add(id)
  }

  static async load(setup: SiteSetup): Promise<ArtifactSiteDesk> {
    return new ArtifactSiteDesk(setup, storedOf(await setup.file.read()))
  }

  threads(id: string): readonly Thread[] {
    const slug = this.setup.service.row(id)?.slug

    return slug ? (this.stored.threads[slug] ?? []) : []
  }

  changed(id: string) {
    if (this.setup.service.row(id)?.access !== 'public') return
    this.waiting.add(id)
    this.save()
    this.later(PUBLISH_DELAY_MS)
  }

  removed(row: ArtifactRow) {
    this.waiting.delete(row.id)
    if (!row.slug) return
    delete this.stored.threads[row.slug]
    this.stored.closing.push(row.slug)
    this.save()
    this.later(0)
  }

  /** Открыть страницу всем, закрыть её или поменять, пишут ли гости. */
  async share(id: string, access: ArtifactAccess, guests: boolean): Promise<ArtifactShareOutcome> {
    const { service } = this.setup
    const row = service.row(id)
    if (!row) return { ok: false, code: 'coming' }
    // Чужой скрипт на домене страниц не живёт (ADR 0315): холст по ссылке не открывается.
    if (row.kind === CANVAS_KIND && access === 'public') return { ok: false, code: 'canvas' }

    try {
      if (access === 'private') {
        // Без сети ссылка продолжала бы открываться: «закрыто» говорим, только когда это правда.
        if (row.slug) await this.close(row.id, row.slug)
        this.waiting.delete(id)
        this.save()
        service.setAccess(id, { access: 'private', slug: '', guests, publicVersion: '' })

        return { ok: true, link: null }
      }
      if (!this.setup.hasEmail()) return { ok: false, code: 'noAccount' }
      // Открывает человек - и видит он показанную версию; у открытой меняется только, пишут ли гости.
      const version = row.access === 'public' ? row.publicVersion : row.version
      const done = await this.publish({ ...row, publicVersion: version }, guests, true)
      if (done.kind !== 'open') return { ok: false, code: 'coming' }
      const slug = done.key
      service.setAccess(id, { access: 'public', slug, guests, publicVersion: version })

      return { ok: true, link: slug }
    } catch (error) {
      if (!(error instanceof CloudFault)) throw error
      if (error.failure === 'accountFull') return { ok: false, code: 'full' }
      if (isForeign(error)) return { ok: false, code: 'otherAccount' }

      return { ok: false, code: error.code === 'signed-out' ? 'noAccount' : 'offline' }
    }
  }

  /** Стереть копию с сервера, а слова гостей забрать автору: последнее - прямо перед закрытием. */
  private async close(id: string, slug: string) {
    const pages = this.need()

    await this.pull(pages)
    const threads = this.stored.threads[slug] ?? []
    await pages.remove(slug)
    this.setup.service.keepThreads(id, threads)
    delete this.stored.threads[slug]
  }

  /** Действие автора над веткой гостей: на сервер, а потом - в свою копию. */
  async act(id: string, act: CommentAct) {
    const slug = this.setup.service.row(id)?.slug
    if (!slug) throw new Error('Страница не публичная')
    await this.need().act(slug, act)
    this.stored.threads[slug] = applyAct(this.stored.threads[slug] ?? [], act)
    this.save()
    this.setup.onChange()
  }

  /** Облако сказало, что комментарии поменялись, или подключился другой аккаунт. */
  async refresh(revision: number) {
    const account = this.setup.account()
    if (this.stored.account !== account) {
      Object.assign(this.stored, { account, revision: 0, threads: {} })
      this.foreign.clear()
      this.save()
    }
    // Счётчик меньше своего - сервер подняли из копии: ветки читаются с начала.
    if (revision < this.stored.revision) this.stored.revision = 0
    if (revision === this.stored.revision) return
    const pages = this.setup.pages()
    if (!pages) return

    await this.pull(pages)
    this.save()
    this.setup.onChange()
  }

  private async pull(pages: CloudPages) {
    // Слов много - сервер отдаёт их порциями.
    for (let isMore = true; isMore;) {
      const news = await pages.threads(this.stored.revision)
      for (const { key, threads } of news.pages) this.arrived(key, threads as Thread[])
      isMore = news.more === true && news.revision > this.stored.revision
      this.stored.revision = news.revision
    }
  }

  /**
   * Книга сверена с облаком. До этого копию не трогаем: устаревший компьютер вернул бы гостям прежнюю
   * версию или открыл заново страницу, которую закрыли на другом. Заход сверки, начатый раньше, чем копия
   * устарела, не в счёт.
   */
  synced(roundStartedAt: number) {
    if (roundStartedAt < this.staleSince) return
    this.isSynced = true
    this.kick()
  }

  /** Копия книги снова могла устареть: сон, обрыв связи. */
  stale() {
    this.isSynced = false
    this.staleSince = Date.now()
  }

  /** Сеть вернулась или IDE запустилась: досказать серверу то, что не дошло. */
  kick() {
    if (this.waiting.size > 0 || this.toClose.length > 0) this.later(0)
  }

  async stop() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    await this.working
  }

  private arrived(slug: string, threads: Thread[]) {
    const { service } = this.setup
    const row = service.rows().find((one) => one.slug === slug)
    const known = new Set(guestWordsIn(this.stored.threads[slug] ?? []).map((one) => one.id))
    this.stored.threads[slug] = threads
    if (!row) return
    const fresh = guestWordsIn(threads).filter((one) => !known.has(one.id) && one.time > row.seenAt)
    const message = fresh.at(-1)
    if (message)
      this.setup.onGuestWords({ id: row.id, title: row.title, message, count: fresh.length })
  }

  private get toClose(): string[] {
    return this.stored.closing.filter((slug) => !this.foreign.has(slug))
  }

  private need(): CloudPages {
    const pages = this.setup.pages()
    if (!pages) throw new CloudFault('offline')

    return pages
  }

  /** Отдать серверу версию для гостей и дослать файлы, которых у него нет. */
  private async publish(row: ArtifactRow, guests: boolean, canReopen: boolean): Promise<Published> {
    const { service, contents } = this.setup
    const pages = this.need()
    const doc = await contents.read(row.publicVersion)
    if (!doc || isCanvasDoc(doc)) return NO_BYTES
    let key = row.slug

    for (let round = 0; round < ROUNDS; round += 1) {
      const reply = await pages.publish({
        key,
        guests,
        owner: service.ownerName(),
        palette: row.palette,
        day: dayOf(row.changedAt),
        ...(row.project && { project: row.project }),
        doc,
      })
      // Прежнего имени на сервере нет (страницу закрыли с другого компьютера): человек открывает заново.
      if (!reply) {
        if (!canReopen) return { kind: 'gone' }
        key = null
        continue
      }
      if (reply.published) return { kind: 'open', key: reply.key }
      ;({ key } = reply)

      for (const src of reply.missing) {
        const file = await contents.asset(row.publicVersion, src)
        if (!file) return NO_BYTES
        await pages.putFile(reply.key, src, await readFile(file.path))
      }
    }

    throw new CloudFault('offline')
  }

  private later(ms: number) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.working = this.working.then(() => this.flush())
    }, ms)
    this.timer.unref()
  }

  private async flush() {
    const { service, pages } = this.setup
    const cloud = pages()
    if (!cloud || !this.isSynced) return

    try {
      for (const slug of this.toClose) {
        try {
          await cloud.remove(slug)
          this.stored.closing = this.stored.closing.filter((one) => one !== slug)
        } catch (error) {
          if (!isForeign(error)) throw error
          this.foreign.add(slug)
        }
      }
      for (const id of [...this.waiting]) {
        const row = service.row(id)
        // Снята с очереди до работы: правка, пришедшая по ходу, поставит её снова.
        this.waiting.delete(id)
        if (row?.access !== 'public') continue

        try {
          // Имени на сервере нет: страницу закрыли на другом компьютере. Сама она заново не открывается.
          if ((await this.publish(row, row.guests, false)).kind === 'gone') {
            service.keepThreads(id, this.threads(id))
            service.setAccess(id, { access: 'private', slug: '', publicVersion: '' })
          }
        } catch (error) {
          // Ссылка другого аккаунта (сменили почту): отсюда её не обновить, останется как есть.
          if (isForeign(error)) continue
          this.waiting.add(id)

          throw error
        }
      }
    } catch (error) {
      console.warn('[artifacts] публичная копия не обновилась, попробую позже:', error)
      this.later(RETRY_MS)
    } finally {
      this.save()
    }
  }

  private save() {
    this.stored.pending = [...this.waiting]
    this.setup.file
      .write(this.stored)
      .catch((error: unknown) =>
        console.warn('[artifacts] публичная сторона не записалась:', error),
      )
  }
}
