import type { ArtifactCard, ArtifactVersion } from '@shared/artifacts'

import { CANVAS_KIND } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { Thread, Message } from '@agentic-workstation/artifact-kit/comments/thread'
import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'
import { checkDocument } from '@agentic-workstation/artifact-kit/schema/check'

import type { ArtifactContents } from './artifact-contents'
import { strip, headOf, merged } from './artifact-doc'
import type { StoredDoc } from './artifact-doc'
import { faceless, healArtifacts } from './artifact-heal'
import { BadFiles, importFiles } from './artifact-import'
import type { NewAsset } from './artifact-import'
import { keepVersion } from './artifact-keep'
import type { NewVersion } from './artifact-keep'
import { withMaps } from './artifact-maps'
import type { ArtifactOwners } from './artifact-owners'
import { paletteOf, versionOf, artifactOf } from './artifact-records'
import type { VersionRow, ArtifactRow, ArtifactBook } from './artifact-records'
import { cardOf, notesOf, numbersOf, versionsOf, artifactsIn } from './artifact-shelf'
import type { ShelfFacts } from './artifact-shelf'
import { AI_NAMES, ownMessage, threadIdOf, ArtifactNotes } from './artifact-threads'
import type { Signer, CommentAi } from './artifact-threads'
import { eraseIn, overdueIn, putInTrash, takeFromTrash } from './artifact-trash'

/** Сколько знаков прежнего названия берёт копия: место остаётся для приписки. */
const COPY_TITLE_MAX = 120

/** Что сохраняют: страницу целиком - новой или следующей версией прежней. */
export type SaveRequest = {
  id: string | null
  page: unknown
  note: string
  author: VersionRow['author']
  /** Цвет новой страницы или новый цвет прежней; null - не менять. */
  palette: string | null
  /** Проект новой страницы. У прежней он свой навсегда: правка из чужого чата её не переносит, null. */
  project: { name: string; path: string } | null
}

export type SaveOutcome =
  { ok: true; id: string; version: string } | { ok: false; problems: string[] }

/**
 * Публичная сторона артефактов (artifact-site.ts): копия страницы на сервере и ветки гостей. Служба
 * только говорит ей, что поменялось, - сеть и повторы у неё свои.
 */
export type ArtifactSite = {
  /** Страница, цвет или доступ к комментариям поменялись: обновить копию. */
  changed: (id: string) => void
  removed: (row: ArtifactRow) => void
  threads: (id: string) => readonly Thread[]
  act: (id: string, act: CommentAct) => Promise<void>
}

export type ArtifactServiceSetup = {
  book: ArtifactBook
  contents: ArtifactContents
  facts: Pick<ShelfFacts, 'problem' | 'linkOf' | 'projectsOf'>
  ownerOf: ArtifactOwners['ownerOf']
  /** Имя автора в комментариях: первое слово имени из системы. */
  ownerName: () => string
  /** Удалённые файлы - из облака и с диска. */
  purge: () => void
  onChange: () => void
  now?: () => number
}

/**
 * Артефакты IDE (ADR 0278): сохранить страницу, показать полку, вернуть версию, перекрасить,
 * удалить, вести комментарии. Окно, инструменты агентов и фоновая запись ходят сюда одними и теми же
 * методами.
 */
export class ArtifactService {
  private readonly notes: ArtifactNotes
  private site: ArtifactSite | null = null

  constructor(private readonly setup: ArtifactServiceSetup) {
    this.notes = new ArtifactNotes(setup.book)
    setup.book.onChange(() => setup.onChange())
  }

  connectSite(site: ArtifactSite) {
    this.site = site
  }

  cards(): ArtifactCard[] {
    const facts: ShelfFacts = {
      ...this.setup.facts,
      guestThreads: (id) => this.site?.threads(id) ?? [],
    }

    return artifactsIn(this.setup.book).map((row) => cardOf(this.setup.book, row, facts))
  }

  row(id: string): ArtifactRow | null {
    return artifactOf(this.setup.book.get(id))
  }

  rows(): ArtifactRow[] {
    return artifactsIn(this.setup.book)
  }

  /** Человек отпустил правку агента: по ссылке - то же, что здесь. */
  updateLink(id: string) {
    const row = this.row(id)
    if (row?.access !== 'public') return
    this.setup.book.write(id, { publicVersion: row.version })
    this.site?.changed(id)
  }

  /** Содержание показанной версии, страница или холст; null - его байтов пока нет на этом компьютере. */
  page(id: string): Promise<StoredDoc | null> {
    return this.setup.contents.read(this.row(id)?.version ?? '')
  }

  /** Версия именно этого артефакта: id версии приходит из адреса страницы и от окна. */
  hasVersion(id: string, versionId: string): boolean {
    return versionOf(this.setup.book.get(versionId))?.artifact === id
  }

  /**
   * Сохранить страницу. Проверка - до любых записей: отказ агент чинит и присылает снова, а полка о
   * неудачной попытке не знает.
   */
  async save(request: SaveRequest): Promise<SaveOutcome> {
    const checked = checkDocument(strip(request.page), 'draft')
    if (!checked.ok) return { ok: false, problems: checked.problems }
    const row = request.id === null ? null : this.row(request.id)
    if (request.id !== null && (!row || row.trashedAt !== null))
      return { ok: false, problems: [`there is no artifact ${request.id}`] }
    if (row?.kind === CANVAS_KIND) {
      return {
        ok: false,
        problems: ['this artifact is a canvas, not a page of blocks: change it with canvas_save'],
      }
    }
    const owner = row ?? (await this.setup.ownerOf(request.project))

    const versions = row ? versionsOf(this.setup.book, row.id).toReversed() : []

    try {
      const { doc, added } = await importFiles(
        checked.doc,
        merged(versions.map((version) => this.setup.contents.assetsIn(version))),
      )
      const ready = await withMaps(doc)
      const id = row?.id ?? crypto.randomUUID()
      const { file, assets } = await this.setup.contents.write(
        id,
        ready,
        added,
        merged(versions.map((version) => version.assets)),
      )

      return this.keep({ id, doc: ready, content: { file, assets }, request, owner })
    } catch (error) {
      if (error instanceof BadFiles) return { ok: false, problems: error.problems }

      throw error
    }
  }

  /**
   * Холст (ADR 0315): файлы уже проверены и показаны агенту, осталось положить их версией. Прежние файлы новая
   * версия берёт теми же записями. refusal спрашивается последним, прямо перед записью версии: пока файлы
   * ложились на диск, холст мог поменяться.
   */
  async saveCanvas(
    doc: CanvasDoc,
    added: readonly NewAsset[],
    request: Omit<SaveRequest, 'page' | 'palette'>,
    refusal: () => string | null,
  ): Promise<SaveOutcome> {
    const row = request.id === null ? null : this.row(request.id)
    const owner = row ?? (await this.setup.ownerOf(request.project))
    const id = row?.id ?? crypto.randomUUID()
    const known = row ? versionsOf(this.setup.book, row.id).toReversed() : []
    const content = await this.setup.contents.write(
      id,
      doc,
      added,
      merged(known.map((version) => version.assets)),
    )
    const problem = refusal()
    if (problem) {
      this.setup.contents.forget(content, known)

      return { ok: false, problems: [problem] }
    }

    return this.keep({ id, doc, content, request: { ...request, palette: null }, owner })
  }

  versions(id: string): ArtifactVersion[] {
    const shown = this.row(id)?.version
    const versions = versionsOf(this.setup.book, id)
    const numbers = numbersOf(versions)

    return versions.map((version) => ({
      id: version.id,
      number: numbers.get(version.id) ?? 1,
      at: version.at,
      note: version.note,
      isShown: version.id === shown,
    }))
  }

  /** Вернуть прежнюю версию: страница снова та, комментарии остаются. false - байтов её здесь нет. */
  async restore(id: string, versionId: string): Promise<boolean> {
    const version = versionOf(this.setup.book.get(versionId))
    const doc = version?.artifact === id ? await this.setup.contents.read(versionId) : null
    if (!doc) return false
    // Версию вернул человек: она сразу и у гостей.
    this.setup.book.write(id, {
      ...headOf(doc),
      version: versionId,
      publicVersion: versionId,
      changedAt: this.time(),
    })
    this.site?.changed(id)

    return true
  }

  /** После сверки с облаком: правки, сделанные порознь, сходятся (artifact-heal.ts). */
  async heal() {
    healArtifacts(this.setup.book)
    for (const { artifact, version } of faceless(this.setup.book)) {
      // Байты есть не везде: лицо вернёт тот компьютер, где версию сохранили.
      const doc = await this.setup.contents.read(version)
      if (doc && this.row(artifact)) this.setup.book.write(artifact, { ...headOf(doc), version })
    }
  }

  setPalette(id: string, palette: string) {
    if (this.row(id) && this.setup.book.write(id, { palette: paletteOf(palette) }))
      this.site?.changed(id)
  }

  /** Копия страницы: приватная, со своими комментариями с нуля. */
  async duplicate(id: string, title: (title: string) => string): Promise<string | null> {
    const row = this.row(id)
    const doc = row && (await this.page(id))
    const version = row && versionOf(this.setup.book.get(row.version))
    if (!row || !doc || !version) return null
    const added = await this.setup.contents.assetsOf(row.version, doc)
    if (!added) return null
    const copy = crypto.randomUUID()
    // Название с припиской длиннее предела схемы больше не прочиталось бы.
    const page = { ...doc, title: title(row.title.slice(0, COPY_TITLE_MAX)) }
    const { file, assets } = await this.setup.contents.write(copy, page, added, {})
    const saved = this.keep({
      id: copy,
      doc: page,
      content: { file, assets },
      request: { note: '', author: 'user', palette: row.palette },
      owner: row,
    })

    return saved.id
  }

  /** В корзину (ADR 0285): публичная ссылка перестаёт открываться, слова гостей остаются заметками. */
  trash(ids: readonly string[]) {
    for (const id of ids) {
      const row = this.row(id)
      if (!row || row.trashedAt !== null) continue
      if (row.slug) {
        this.notes.keep(id, this.site?.threads(id) ?? [])
        this.site?.removed(row)
      }
      putInTrash(this.setup.book, id, this.time())
    }
    this.setup.book.commit()
  }

  untrash(ids: readonly string[]) {
    for (const id of ids) if (this.row(id)) takeFromTrash(this.setup.book, id)
    this.setup.book.commit()
  }

  /** Стереть навсегда, со всеми версиями: место освобождается сразу. */
  erase(ids: readonly string[]) {
    for (const id of ids) {
      const row = this.row(id)
      if (!row) continue
      if (row.slug) this.site?.removed(row)
      eraseIn(this.setup.book, id)
    }
    this.setup.book.commit()
    this.setup.purge()
  }

  /** Стереть то, что отлежало в корзине свой срок. */
  eraseOverdue() {
    const ids = overdueIn(this.setup.book, this.time())
    if (ids.length > 0) this.erase(ids)
  }

  // --- комментарии --------------------------------------------------------------------------

  threads(id: string): Thread[] {
    return [...notesOf(this.setup.book, id), ...(this.site?.threads(id) ?? [])]
  }

  ownerName(): string {
    return this.setup.ownerName()
  }

  /**
   * Действие автора над комментарием. Новая ветка на публичной странице видна всем, на приватной
   * остаётся заметкой; дальше ветка живёт там, где её завели. ai - действует ИИ автора: слова
   * подписаны им, а не автором.
   */
  async act(id: string, act: CommentAct, ai: CommentAi | null = null): Promise<void> {
    const row = this.row(id)
    if (!row) throw new Error('Такого артефакта нет')
    const own = this.signed(act, ai ? { by: AI_NAMES[ai], ai } : { by: this.ownerName() })
    const isNote = act.act === 'add' ? row.access !== 'public' : this.notes.has(threadIdOf(act))
    if (isNote) this.notes.act(id, own)
    else if (this.site) await this.site.act(id, own)
    else throw new Error('Публичная сторона артефактов ещё не поднялась')
  }

  /** Страницу закрывают: ветки гостей остаются у автора заметками. */
  keepThreads(id: string, threads: readonly Thread[]) {
    this.notes.keep(id, threads)
  }

  /** Автор открыл комментарии: чужие слова прочитаны. */
  seen(id: string) {
    const row = this.row(id)
    const last = Math.max(
      0,
      ...(this.site?.threads(id) ?? []).flatMap((one) => one.messages.map((m) => m.time)),
    )
    if (row && last > row.seenAt) this.setup.book.write(id, { seenAt: Math.max(last, this.time()) })
  }

  /** Поля публичной стороны: адрес, доступ, можно ли гостям писать. */
  setAccess(
    id: string,
    fields: {
      access?: 'private' | 'public'
      slug?: string
      guests?: boolean
      publicVersion?: string
    },
  ) {
    this.setup.book.write(id, fields)
  }

  // --- внутреннее ---------------------------------------------------------------------------

  private keep(version: Omit<NewVersion, 'at'>): { ok: true; id: string; version: string } {
    const id = keepVersion(this.setup.book, { ...version, at: this.time() })
    this.setup.purge()

    return { ok: true, id: version.id, version: id }
  }

  private signed(act: CommentAct, signer: Signer): CommentAct {
    const sign = (message: Message) => ownMessage(message, signer, this.time())
    if (act.act === 'add')
      return { ...act, thread: { ...act.thread, message: sign(act.thread.message) } }

    return act.act === 'reply' ? { ...act, message: sign(act.message) } : act
  }

  private time() {
    return (this.setup.now ?? Date.now)()
  }
}
