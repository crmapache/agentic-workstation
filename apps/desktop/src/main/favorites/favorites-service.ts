import type { ProjectFavorites } from '@shared/favorites'
import type { FileMove } from '@shared/file-ops'

import { readEntry, sortEntries } from '../fs/directory-reader'
import { placeOf } from '../fs/file-ops'
import type { JsonFile } from '../storage/json-file'
import type { FavoritesState } from './favorites-state'
import { withFavorite, foldersOfMoves, movedFavorites, parseFavorites } from './favorites-state'

const NONE: readonly string[] = []

/**
 * Избранное проектов (ADR 0266): файлы и папки, отмеченные в дереве. Хранится по папке проекта, а не
 * по его id - id у открытого заново другой, а отметки должны дождаться. Отмеченное едет за
 * файлом при переносе; пропавшее с диска в список не попадает, но помнится.
 */
export class FavoritesService {
  /** Отметку поставили или сняли: синхронизации настроек (ADR 0280). */
  onChanged: () => void = () => undefined
  /** Переносы - по одному: второй ищет отметку уже там, куда её увёл первый. */
  private moving: Promise<void> = Promise.resolve()

  private constructor(
    private state: FavoritesState,
    private readonly file: JsonFile<FavoritesState>,
    private readonly onMoved: (root: string, favorites: ProjectFavorites) => void,
  ) {}

  static async load(
    file: JsonFile<FavoritesState>,
    onMoved: (root: string, favorites: ProjectFavorites) => void,
  ): Promise<FavoritesService> {
    return new FavoritesService(parseFavorites(await file.read()), file, onMoved)
  }

  /** Избранное, каким оно лежит на диске сейчас: папки сверху, внутри групп - по имени. */
  async list(root: string): Promise<ProjectFavorites> {
    const paths = this.pathsOf(root)
    const found = await Promise.all(paths.map((path) => readEntry(root, path)))
    const entries = found.filter((entry) => entry !== null)

    return { entries: sortEntries(entries), missing: paths.filter((_, at) => found[at] === null) }
  }

  /** Отметить или снять отметку. Путь за проектом и сам корень в избранное не берутся. */
  async set(root: string, paths: readonly string[], favorite: boolean): Promise<ProjectFavorites> {
    const valid = paths.filter((path) => placeOf(root, path) !== null)

    await this.write(root, withFavorite(this.pathsOf(root), valid, favorite))

    return this.list(root)
  }

  /**
   * Файлы переехали - из дерева или вне IDE. Об отмеченной папке, чьи файлы разъехались, спрашивается
   * диск: сама она на месте - остаётся отмеченной, пропала - отметка уходит за файлами.
   */
  moved(root: string, moves: readonly FileMove[]): Promise<void> {
    this.moving = this.moving.then(() => this.follow(root, moves))

    return this.moving
  }

  private async follow(root: string, moves: readonly FileMove[]): Promise<void> {
    const folders = foldersOfMoves(this.pathsOf(root), moves)
    const left = await Promise.all(folders.map((path) => readEntry(root, path)))
    const gone = new Set(folders.filter((_, index) => left[index] === null))
    const current = this.pathsOf(root)
    const next = movedFavorites(current, moves, gone)

    if (next.join('\n') === current.join('\n')) return

    // Перенос уже случился: не записалось - список в памяти всё равно верный.
    await this.write(root, next).catch((error: unknown) =>
      console.warn('[favorites] перенос не записан:', error),
    )
    this.onMoved(root, await this.list(root))
  }

  /** Отмеченные пути, даже если файла сейчас нет на диске. */
  all(root: string): readonly string[] {
    return this.pathsOf(root)
  }

  private pathsOf(root: string): readonly string[] {
    return this.state[root] ?? NONE
  }

  /** Список - сразу в памяти, запись следом: два действия подряд видят друг друга. */
  private async write(root: string, paths: string[]): Promise<void> {
    const { [root]: _previous, ...others } = this.state

    this.state = paths.length > 0 ? { ...others, [root]: paths } : others
    this.onChanged()
    await this.file.write(this.state)
  }
}
