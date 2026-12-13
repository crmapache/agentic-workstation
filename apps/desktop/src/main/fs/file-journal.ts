import { randomUUID } from 'node:crypto'

import type { FileMove, FileOpCode, FileOpsEffect, FileOpsOutcome } from '@shared/file-ops'

/**
 * Шаг действия с файлами - то, что надо знать, чтобы его отменить (ADR 0189). Пути от корня
 * проекта; from и to у шагов «снаружи» - абсолютные пути вне проекта (вставка вырезанного из
 * Finder, Проводника, другого проекта).
 */
export type FileStep =
  /** Появилось: создано, скопировано, вставлено, возвращено. Отмена - в корзину. */
  | { kind: 'add'; path: string }
  /** Убрано в корзину; place - где оно там (null - система не сказала, вернуть нельзя). */
  | { kind: 'trash'; path: string; place: string | null }
  /** Перенесено внутри проекта; references - с правкой ссылок. */
  | { kind: 'move'; from: string; to: string; references: boolean }
  /** Перенесено в проект снаружи. Отмена - обратно, туда, откуда взяли. */
  | { kind: 'bring'; from: string; path: string }
  /** Унесено из проекта наружу (отмена «bring»). */
  | { kind: 'send'; path: string; to: string }

/** Сколько действий помнить на всю IDE: старше - отмена скажет «уже нельзя». */
const JOURNAL_LIMIT = 200

/**
 * Журнал отмены действий дерева: окно держит лишь ключи в своём порядке (⌘Z, ⇧⌘Z), а что
 * именно отменять - здесь, с путями, которым главный процесс верит, потому что записал их сам.
 * Отмена забирает запись и кладёт новую - её отмена и есть повтор. В памяти: перезапуск IDE
 * историю отмены не переживает, как в Finder.
 */
export class FileJournal {
  private readonly entries = new Map<string, { root: string; steps: FileStep[] }>()

  record(root: string, steps: readonly FileStep[]): string | null {
    if (steps.length === 0) return null

    const token = randomUUID()

    this.entries.set(token, { root, steps: [...steps] })

    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= JOURNAL_LIMIT) break

      this.entries.delete(oldest)
    }

    return token
  }

  /** Забрать шаги для отмены; чужой проект или забытый ключ - null. */
  take(root: string, token: string): FileStep[] | null {
    const entry = this.entries.get(token)

    if (!entry || entry.root !== root) return null

    this.entries.delete(token)

    return entry.steps
  }
}

/** Что шаги сделали с проектом - окну: вкладки, раскрытое и выделение - следом. */
export const effectOf = (steps: readonly FileStep[]): FileOpsEffect => {
  const effect: FileOpsEffect = { moved: [], added: [], removed: [] }

  for (const step of steps) {
    if (step.kind === 'move') effect.moved.push({ from: step.from, to: step.to })
    else if (step.kind === 'add' || step.kind === 'bring') effect.added.push(step.path)
    else effect.removed.push(step.path)
  }

  return effect
}

/**
 * Итог действия над набором: часть могла не выйти. Ничего не вышло - отказ с первой причиной
 * (окно с полем имени покажет её у поля), иначе - что вышло, ключ отмены и сколько не вышло.
 * Делать было нечего - пустой итог без ключа.
 */
export class FileBatch {
  readonly steps: FileStep[] = []
  private failed = 0
  private code: FileOpCode | null = null
  readonly references = { count: 0, files: 0, skipped: 0 }

  done(step: FileStep): void {
    this.steps.push(step)
  }

  fail(code: FileOpCode): void {
    this.failed += 1
    this.code ??= code
  }

  outcome(journal: FileJournal, root: string): FileOpsOutcome {
    // Не вышло ничего, но и делать было нечего (вырезанное уже в этой папке) - не отказ.
    if (this.steps.length === 0 && this.code) return { ok: false, code: this.code }

    return {
      ok: true,
      effect: effectOf(this.steps),
      undo: journal.record(root, this.steps),
      failed: this.failed,
      code: this.code,
      references: { ...this.references },
    }
  }
}

/** Переносы в обратную сторону и в обратном порядке: отмена кладёт всё туда, где взяла. */
export const reversedMoves = (moves: readonly FileMove[]): FileMove[] =>
  [...moves].reverse().map(({ from, to }) => ({ from: to, to: from }))
