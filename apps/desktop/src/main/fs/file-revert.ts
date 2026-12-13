import { lstat } from 'node:fs/promises'

import type { FileMove, FileOpCode } from '@shared/file-ops'

import type { FileStep, FileBatch } from './file-journal'
import { placeOf } from './file-ops'
import { relocate } from './file-paste'

/** Чем отмена делает своё: те же действия, что у дерева, - в той же очереди проекта. */
export type RevertTools = {
  root: string
  trash: (path: string) => Promise<void>
  move: (move: FileMove, references: boolean) => Promise<void>
  restore: (place: string, absolute: string) => Promise<FileOpCode | null>
  /** Локальная история узнаёт возвращённое из корзины как есть. */
  settle: (paths: readonly string[]) => Promise<void>
}

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

/** Вернуть принесённое снаружи туда, откуда его взяли, или принести унесённое снова. */
const carry = async (from: string | null, to: string | null): Promise<FileOpCode | null> => {
  if (!from || !to) return 'invalidName'
  if (!(await exists(from))) return 'missing'
  if (await exists(to)) return 'exists'

  try {
    await relocate(from, to)

    return null
  } catch (error) {
    console.warn('[files] отмена не перенесла:', error)

    return 'failed'
  }
}

/**
 * Шаги действия в обратную сторону и в обратном порядке (ADR 0189): появившееся - в корзину,
 * убранное - из корзины на место, перенесённое - назад (с правкой ссылок, если она была).
 * Каждый вышедший шаг ложится в batch своей противоположностью - её отмена и будет повтором.
 * Не вышедший - отказом с причиной, остальные идут дальше.
 */
export const revertSteps = async (
  steps: readonly FileStep[],
  batch: FileBatch,
  tools: RevertTools,
): Promise<void> => {
  const { root } = tools

  for (const step of [...steps].reverse()) {
    if (step.kind === 'add') {
      await tools.trash(step.path)
    } else if (step.kind === 'move') {
      await tools.move({ from: step.to, to: step.from }, step.references)
    } else if (step.kind === 'trash') {
      const absolute = placeOf(root, step.path)
      const failure =
        !step.place || !absolute ? 'notInTrash' : await tools.restore(step.place, absolute)

      if (failure) {
        batch.fail(failure)
        continue
      }

      await tools.settle([step.path])
      batch.done({ kind: 'add', path: step.path })
    } else if (step.kind === 'bring') {
      const failure = await carry(placeOf(root, step.path), step.from)

      if (failure) batch.fail(failure)
      else batch.done({ kind: 'send', path: step.path, to: step.from })
    } else {
      const failure = await carry(step.to, placeOf(root, step.path))

      if (failure) batch.fail(failure)
      else batch.done({ kind: 'bring', from: step.to, path: step.path })
    }
  }
}
