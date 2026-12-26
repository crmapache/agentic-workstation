import type {
  SecretUse,
  SecretDraft,
  SecretScope,
  SecretsView,
  SecretTarget,
  SecretsOutcome,
  SecretCopyOutcome,
  SecretFolderDraft,
  SecretRevealOutcome,
} from '@shared/secrets'

import { HOME_PLACE } from '../workspace/project-places'
import type { ProjectPlaces } from '../workspace/project-places'
import type { SecretBook } from './secret-book'
import type { SecretClipboard } from './secret-clipboard'
import { draftValues, DELETED_VALUES } from './secret-drafts'
import {
  folderNamed,
  liveFolders,
  folderNameOf,
  folderViewOf,
  placeOfScope,
  folderOfEntry,
} from './secret-folders'
import { byPlace, placesAfterMove } from './secret-order'
import type { SecretEntry, SecretFolder } from './secret-records'
import { FOLDER_RECORD_KIND } from './secret-records'
import { scrubPattern } from './secret-scrub'
import { viewOf, targetValue, secretValuesOf } from './secret-views'

export type SecretsServiceOptions = {
  book: SecretBook
  places: ProjectPlaces
  clipboard: SecretClipboard
  /** Открытые проекты: после перемены каждый получает свой вид. */
  openProjects: () => string[]
  onView: (view: SecretsView) => void
  now?: () => number
}

/**
 * Хранилище секретов (ADR 0168) для окна: записи и папки проекта и общие (Home, ADR 0169),
 * правка из формы, «глаз» и копирование по нажатию человека. Значения в окно уходят только ответом на «глаз»;
 * копирует сам главный процесс (secret-clipboard.ts). Что делает ИИ - secret-access.ts.
 */
export class SecretsService {
  private pattern: RegExp | null | undefined
  private readonly now: () => number

  constructor(private readonly options: SecretsServiceOptions) {
    this.now = options.now ?? Date.now
    options.book.onChange(() => {
      this.pattern = undefined
      void this.broadcast()
    })
  }

  get book(): SecretBook {
    return this.options.book
  }

  get places(): ProjectPlaces {
    return this.options.places
  }

  /** Живые записи, видные в проекте, по своим местам: его и общие; у Home - только общие. */
  async visible(projectPath: string): Promise<SecretEntry[]> {
    const place = await this.options.places.keyOf(projectPath)

    return this.options.book
      .all()
      .filter((entry) => !entry.deleted && (entry.place === place || entry.place === HOME_PLACE))
      .sort(byPlace)
  }

  /** Живые папки, видные в проекте, по id: его и общие; у Home - только общие. */
  async folders(projectPath: string): Promise<Map<string, SecretFolder>> {
    const place = await this.options.places.keyOf(projectPath)
    const folders = liveFolders(this.options.book.folders(), [place, HOME_PLACE])

    return new Map(folders.map((folder) => [folder.id, folder]))
  }

  /** Живая папка раздела по имени, без учёта регистра: так её называет ИИ. */
  async folderNamed(projectPath: string, scope: SecretScope, name: string) {
    const place = placeOfScope(scope, await this.options.places.keyOf(projectPath))

    return folderNamed([...(await this.folders(projectPath)).values()], place, name)
  }

  async view(projectPath: string): Promise<SecretsView> {
    const entries = await this.visible(projectPath)
    const folders = await this.folders(projectPath)

    return {
      projectPath,
      available: this.options.book.available,
      isHome: this.options.places.isHome(projectPath),
      entries: entries.map((entry) =>
        viewOf(entry, this.lastUse(entry.id), folderOfEntry(entry, folders)?.id ?? null),
      ),
      folders: [...folders.values()].map(folderViewOf),
    }
  }

  async save(projectPath: string, draft: SecretDraft): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }

    const current = draft.id ? await this.find(projectPath, draft.id) : null

    if (draft.id && !current) return { ok: false, code: 'notFound' }

    const place = await this.options.places.keyOf(projectPath)
    const folder = draft.folder ? (await this.folders(projectPath)).get(draft.folder) : null

    if (draft.folder && folder?.place !== placeOfScope(draft.scope, place))
      return { ok: false, code: 'badFolder' }

    const values = draftValues(draft, current, place, this.now())

    if (!values.ok) return values

    const id = current ? current.id : book.create(values.values)

    if (current) book.write(current.id, values.values)

    return { ok: true, view: await this.view(projectPath), id }
  }

  async remove(projectPath: string, id: string): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }
    if (!(await this.find(projectPath, id))) return { ok: false, code: 'notFound' }

    book.write(id, DELETED_VALUES)
    book.forgetUses(id)

    return { ok: true, view: await this.view(projectPath), id }
  }

  /**
   * Поставить запись перед beforeId в её группе - папке или разделе без папки; null - в конец
   * (ADR 0292). Соседа в группе уже нет (убрали, пока несли) - отказ: место непонятно.
   */
  async move(projectPath: string, id: string, beforeId: string | null): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }

    const entry = await this.find(projectPath, id)

    if (!entry) return { ok: false, code: 'notFound' }

    const folders = await this.folders(projectPath)
    const folderId = folderOfEntry(entry, folders)?.id
    const group = (await this.visible(projectPath)).filter(
      (one) => one.place === entry.place && folderOfEntry(one, folders)?.id === folderId,
    )

    if (beforeId !== null && !group.some((one) => one.id === beforeId))
      return { ok: false, code: 'notFound' }

    const places = placesAfterMove(group, id, beforeId)

    for (const [moved, rank] of places) book.write(moved, { rank }, true)

    if (places.size) book.commit()

    return { ok: true, view: await this.view(projectPath), id }
  }

  async setFavorite(projectPath: string, id: string, favorite: boolean): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }
    if (!(await this.find(projectPath, id))) return { ok: false, code: 'notFound' }

    book.write(id, { favorite })

    return { ok: true, view: await this.view(projectPath), id }
  }

  /** Новая папка в разделе или новое имя: имя в месте папки не повторяется. */
  async saveFolder(projectPath: string, draft: SecretFolderDraft): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }

    const folders = await this.folders(projectPath)
    const current = draft.id ? folders.get(draft.id) : null

    if (draft.id && !current) return { ok: false, code: 'notFound' }

    const named = folderNameOf(draft.name)

    if (!named.ok) return named

    const place =
      current?.place ?? placeOfScope(draft.scope, await this.options.places.keyOf(projectPath))

    if (folderNamed([...folders.values()], place, named.name, current?.id ?? null))
      return { ok: false, code: 'folderExists' }

    const id = current
      ? current.id
      : book.create({ place, name: named.name, createdAt: this.now() }, FOLDER_RECORD_KIND)

    if (current) book.write(current.id, { name: named.name })

    return { ok: true, view: await this.view(projectPath), id }
  }

  /** Удалить папку: её записи остаются в том же разделе, без папки, и встают там по алфавиту. */
  async removeFolder(projectPath: string, id: string): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }
    if (!(await this.folders(projectPath)).has(id)) return { ok: false, code: 'notFound' }

    for (const entry of book.all()) {
      if (!entry.deleted && entry.folder === id) book.write(entry.id, { folder: '', rank: '' })
    }

    book.write(id, { deleted: true })

    return { ok: true, view: await this.view(projectPath), id }
  }

  async reveal(
    projectPath: string,
    id: string,
    target: SecretTarget,
  ): Promise<SecretRevealOutcome> {
    const entry = await this.find(projectPath, id)
    const found = entry ? targetValue(entry, target, this.now()) : null

    return found ? { ok: true, ...found } : { ok: false, code: 'notFound' }
  }

  async copy(projectPath: string, id: string, target: SecretTarget): Promise<SecretCopyOutcome> {
    const entry = await this.find(projectPath, id)
    const found = entry ? targetValue(entry, target, this.now()) : null

    if (!entry || !found) return { ok: false, code: 'notFound' }

    const clearsAt = await this.options.clipboard.copy(found.value)

    this.options.book.addUse(id, {
      at: this.now(),
      field: target.includes(':') ? labelOf(entry, target) : target,
      purpose: 'copy',
      where: 'clipboard',
      who: 'You',
      refused: false,
    })

    return { ok: true, clearsAt }
  }

  async uses(projectPath: string, id: string): Promise<SecretUse[]> {
    return (await this.find(projectPath, id)) ? this.options.book.uses(id) : []
  }

  /** Маска ответов инструментов: значения всех живых записей, на всех проектах. */
  scrub(): RegExp | null {
    this.pattern ??= scrubPattern(
      this.options.book
        .all()
        .filter((entry) => !entry.deleted)
        .flatMap(secretValuesOf),
    )

    return this.pattern
  }

  /** Запись, видная в проекте; чужая (другой проект) - null, как будто её нет. */
  async find(projectPath: string, id: string): Promise<SecretEntry | null> {
    return (await this.visible(projectPath)).find((entry) => entry.id === id) ?? null
  }

  private lastUse(id: string): number {
    return this.options.book.uses(id).find((use) => use.who !== 'You')?.at ?? 0
  }

  private async broadcast() {
    for (const projectPath of this.options.openProjects()) {
      try {
        this.options.onView(await this.view(projectPath))
      } catch (error) {
        console.warn('[secrets] вид проекта не собрался', projectPath, error)
      }
    }
  }
}

/** Подпись своего поля или переменной для журнала: имя, а не id. */
const labelOf = (entry: SecretEntry, target: SecretTarget): string => {
  const [kind, id] = target.split(':')
  const list = kind === 'field' ? entry.fields : entry.vars

  return list.find((one) => one.id === id)?.name ?? kind ?? target
}
