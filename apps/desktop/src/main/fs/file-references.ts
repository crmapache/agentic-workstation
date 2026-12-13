import { stat, readFile } from 'node:fs/promises'

import type { FileMove, FileOpFailure, FileOpOutcome, ReferencePlan } from '@shared/file-ops'
import type { HistoryCause } from '@shared/local-history'
import type { ProjectFileList } from '@shared/search'

import { checkMove, moveEntry } from './file-ops'
import { resolveInsideRoot } from './project-paths'
import { decodeText } from './text-file.utils'
import { writeTextFile } from './text-write'
import { pathAliases, isPathConfig } from './references/path-aliases'
import type { FileEdits } from './references/reference-plan'
import { planFile, applyEdits, indexedMove, projectIndex } from './references/reference-plan'
import { flavorOf } from './references/specifiers'

/** Файл больше этого - сборка, лог или данные, а не исходник со ссылками: не читаем. */
const MAX_SOURCE_BYTES = 1_000_000

/** Сколько файлов читать разом: проект на десятки тысяч файлов - не десятки тысяч открытых. */
const READ_BATCH = 64

/** Сколько файлов разбирать подряд, не отдавая цикл событий: главный процесс не замирает. */
const PLAN_BATCH = 200

const breathe = () => new Promise((resolve) => setImmediate(resolve))

/**
 * Локальная история (ADR 0045): перенос едет вместе с историей файла, правка ссылок - своей
 * причиной, а не «извне», удаляемое запоминается до корзины.
 */
export type FileOpsHistory = {
  expect: (root: string, path: string, cause: HistoryCause) => void
  settle: (root: string, paths: readonly string[], cause?: HistoryCause) => Promise<void>
  /** Перенос - работой в очереди истории проекта: её сверка не увидит его наполовину. */
  move: (root: string, from: string, rename: () => Promise<FileOpOutcome>) => Promise<FileOpOutcome>
}

/** Перенос с правкой ссылок: сколько ссылок в скольких файлах переписано и сколько пропущено. */
export type MovedWithReferences =
  { ok: true; path: string; references: number; files: number; skipped: number } | FileOpFailure

/** Файлы проекта, их тексты со ссылками и синонимы путей - один раз на план. */
type ProjectSources = {
  texts: Map<string, string>
  index: ReturnType<typeof projectIndex>
  aliases: ReturnType<typeof pathAliases>
  truncated: boolean
}

/** Тексты файлов, где могут быть ссылки, и конфигов с синонимами путей. */
const readSources = async (
  root: string,
  paths: readonly string[],
): Promise<Map<string, string>> => {
  const texts = new Map<string, string>()
  const wanted = paths.filter((path) => flavorOf(path) !== null || isPathConfig(path))

  for (let at = 0; at < wanted.length; at += READ_BATCH) {
    await Promise.all(
      wanted.slice(at, at + READ_BATCH).map(async (path) => {
        const absolute = resolveInsideRoot(root, path)
        // Размер - до чтения: собранный бандл в репозитории не читается целиком зря.
        const size = absolute ? (await stat(absolute).catch(() => null))?.size : undefined
        const buffer =
          absolute && size !== undefined && size <= MAX_SOURCE_BYTES
            ? await readFile(absolute).catch(() => null)
            : null

        // Только честный UTF-8: файл в cp1251 после «правки» потерял бы всю кириллицу.
        const decoded = buffer ? decodeText(buffer) : null

        if (decoded) texts.set(path, decoded.text)
      }),
    )
  }

  return texts
}

/**
 * Перенос с правкой ссылок (ADR 0043): ссылки ищутся заново на каждый перенос - по текущему
 * диску, а не по снимку, сделанному, пока человек набирал имя.
 */
export class ReferenceMover {
  constructor(
    private readonly listFiles: (root: string) => Promise<ProjectFileList>,
    private readonly history?: FileOpsHistory,
  ) {}

  /** Сколько и где ссылок на переносимое - сумма по переносам набора, по файлам. */
  async plan(root: string, moves: readonly FileMove[]): Promise<ReferencePlan> {
    const sources = await this.sources(root)
    const counts = new Map<string, number>()

    for (const move of moves) {
      for (const file of await this.edits(sources, move)) {
        counts.set(file.path, (counts.get(file.path) ?? 0) + file.edits.length)
      }
    }

    const files = [...counts]
      .map(([path, count]) => ({ path, count }))
      .sort((left, right) => left.path.localeCompare(right.path))

    return {
      files,
      total: files.reduce((sum, file) => sum + file.count, 0),
      truncated: sources.truncated,
    }
  }

  /**
   * Перенос; с updateReferences - сначала план правок по старым местам, потом перенос, потом
   * правки в файлах уже на новых местах. Файл, поменявшийся между планом и записью, не
   * трогается: правка легла бы мимо.
   */
  async move(
    root: string,
    move: FileMove,
    updateReferences: boolean,
  ): Promise<MovedWithReferences> {
    const checked = await checkMove(root, move.from, move.to)

    if ('ok' in checked) return checked

    const edits = updateReferences ? await this.edits(await this.sources(root), move) : []
    const { history } = this
    const rename = () => moveEntry(root, move.from, move.to)
    const moved = await (history ? history.move(root, move.from, rename) : rename())

    if (!moved.ok) return moved

    for (const file of edits) history?.expect(root, file.movedTo, 'refactor')

    const written = await Promise.all(edits.map((file) => this.rewrite(root, file)))

    await history?.settle(
      root,
      edits.map((file) => file.movedTo),
      'refactor',
    )

    return {
      ok: true,
      path: moved.path,
      references: written.reduce((sum, count) => sum + count, 0),
      files: written.filter((count) => count > 0).length,
      skipped: written.filter((count) => count === 0).length,
    }
  }

  private async sources(root: string): Promise<ProjectSources> {
    const { paths, truncated } = await this.listFiles(root)
    const texts = await readSources(root, paths)

    return {
      texts,
      index: projectIndex(paths),
      aliases: pathAliases(paths.filter(isPathConfig), (path) => texts.get(path) ?? null),
      truncated,
    }
  }

  private async edits(sources: ProjectSources, move: FileMove): Promise<FileEdits[]> {
    const { texts, index, aliases } = sources
    const planned = indexedMove(index, move)
    const edits: FileEdits[] = []

    for (const [at, [path, body]] of [...texts].entries()) {
      if (at > 0 && at % PLAN_BATCH === 0) await breathe()

      try {
        const file = planFile(index, aliases, planned, path, body)

        if (file) edits.push(file)
      } catch (error) {
        // Один странный файл не мешает переносу: его ссылки просто не правятся.
        console.warn('[files] ссылки в файле не разобрались:', path, error)
      }
    }

    return edits.sort((left, right) => left.path.localeCompare(right.path))
  }

  /**
   * Правки одного файла на его новом месте; ответ - сколько легло (0 - файл не тронут). Пишет
   * обычная запись файлов проекта: целиком через временный файл, не за проект по ссылке, и
   * выход из IDE её дождётся.
   */
  private async rewrite(root: string, file: FileEdits): Promise<number> {
    const absolute = resolveInsideRoot(root, file.movedTo)

    if (!absolute) return 0

    try {
      const decoded = decodeText(await readFile(absolute))
      const next = decoded ? applyEdits(decoded.text, file.edits) : null

      if (!decoded || next === null) return 0

      const written = await writeTextFile(root, file.movedTo, {
        text: next,
        bom: decoded.bom,
        expected: null,
      })

      return written.kind === 'saved' ? file.edits.length : 0
    } catch (error) {
      console.warn('[files] ссылки не переписались:', error)

      return 0
    }
  }
}
