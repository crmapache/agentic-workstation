import type {
  SecretUse,
  SecretDraft,
  SecretsView,
  SecretTarget,
  SecretsOutcome,
  SecretCopyOutcome,
  SecretRevealOutcome,
} from '@shared/secrets'

import type { SecretBook } from './secret-book'
import type { SecretClipboard } from './secret-clipboard'
import { draftValues, DELETED_VALUES } from './secret-drafts'
import { HOME_PLACE } from './secret-places'
import type { SecretPlaces } from './secret-places'
import type { SecretEntry } from './secret-records'
import { scrubPattern } from './secret-scrub'
import { viewOf, targetValue, secretValuesOf } from './secret-views'

export type SecretsServiceOptions = {
  book: SecretBook
  places: SecretPlaces
  clipboard: SecretClipboard
  /** Открытые проекты: после перемены каждый получает свой вид. */
  openProjects: () => string[]
  onView: (view: SecretsView) => void
  now?: () => number
}

/**
 * Хранилище секретов (ADR 0168) для окна: записи проекта и общие (Home), правка из формы,
 * «глаз» и копирование по нажатию человека. Значения в окно уходят только ответом на «глаз»;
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

  get places(): SecretPlaces {
    return this.options.places
  }

  /** Живые записи, видные в проекте: его и общие; у Home - только общие. */
  async visible(projectPath: string): Promise<SecretEntry[]> {
    const place = await this.options.places.keyOf(projectPath)

    return this.options.book
      .all()
      .filter((entry) => !entry.deleted && (entry.place === place || entry.place === HOME_PLACE))
      .sort((a, b) => a.title.localeCompare(b.title))
  }

  async view(projectPath: string): Promise<SecretsView> {
    const entries = await this.visible(projectPath)

    return {
      projectPath,
      available: this.options.book.available,
      isHome: this.options.places.isHome(projectPath),
      entries: entries.map((entry) => viewOf(entry, this.lastUse(entry.id))),
    }
  }

  async save(projectPath: string, draft: SecretDraft): Promise<SecretsOutcome> {
    const { book } = this.options

    if (!book.available) return { ok: false, code: 'noKeychain' }

    const current = draft.id ? await this.find(projectPath, draft.id) : null

    if (draft.id && !current) return { ok: false, code: 'notFound' }

    const place = await this.options.places.keyOf(projectPath)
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
