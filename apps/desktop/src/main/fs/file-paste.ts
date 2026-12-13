import { cp, rm, lstat, mkdir, rename, readdir, realpath, writeFile } from 'node:fs/promises'
import { sep, dirname, basename, relative, isAbsolute } from 'node:path'

import type { FileOpCode } from '@shared/file-ops'

import type { FileStep } from './file-journal'
import { placeOf, copyName, childPath, moveEntry } from './file-ops'
import { toWindowPath, toWindowRelative } from './project-paths'

/**
 * Вставка в дерево из системного буфера (ADR 0189): файлы и папки по абсолютным путям - из
 * Finder, Проводника, другого проекта IDE и из этого же, - и картинка без файла. Скопированное
 * ложится под свободным именем, как в Finder; вырезанное переносится.
 */

/** Имя картинки из буфера без файла (снимок экрана, картинка из браузера); занято - «image copy». */
export const IMAGE_NAME = 'image.png'

/** Шаг вышел, отказ с причиной, или делать нечего (вырезанное уже лежит в этой папке). */
export type PasteResult = FileStep | FileOpCode | null

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

const childOf = (directory: string, name: string) =>
  directory ? `${directory}/${toWindowPath(name)}` : toWindowPath(name)

/** inner - то же место, что outer, или внутри него: папку в саму себя не вставить. */
const isWithin = (inner: string, outer: string) => {
  const path = relative(outer.normalize('NFC'), inner.normalize('NFC'))

  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

/**
 * Путь от корня проекта, если абсолютный путь в проекте (сам корень - нет: его не переносят и
 * не копируют внутрь себя). Finder отдаёт настоящий путь, а корень проекта бывает ссылкой -
 * сверяется и с ней, и с её целью.
 */
export const insideRoot = async (root: string, absolute: string): Promise<string | null> => {
  for (const base of new Set([root, await realpath(root).catch(() => root)])) {
    const path = relative(base, absolute)

    if (path && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)) {
      return toWindowRelative(path)
    }
  }

  return null
}

/** Перенести на другое место; на другой диск rename не умеет - копия и удаление старого. */
export const relocate = async (from: string, to: string): Promise<void> => {
  await mkdir(dirname(to), { recursive: true })

  try {
    await rename(from, to)
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EXDEV')) throw error

    await cp(from, to, {
      recursive: true,
      errorOnExist: true,
      force: false,
      verbatimSymlinks: true,
    })
    await rm(from, { recursive: true, force: true })
  }
}

/** Копия source в папку проекта toDirectory - под свободным именем. */
export const copyIn = async (
  root: string,
  source: string,
  toDirectory: string,
): Promise<PasteResult> => {
  const directory = placeOf(root, toDirectory, true)

  if (!directory) return 'invalidName'
  if (!(await exists(source))) return 'missing'
  if (isWithin(directory, source)) return 'intoItself'

  const taken = new Set(await readdir(directory).catch(() => []))
  const path = childOf(toDirectory, copyName(basename(source), taken))
  const target = placeOf(root, path)

  if (!target) return 'invalidName'

  try {
    await cp(source, target, {
      recursive: true,
      errorOnExist: true,
      force: false,
      verbatimSymlinks: true,
    })

    return { kind: 'add', path }
  } catch (error) {
    console.warn('[files] не скопировалось:', error)

    return 'failed'
  }
}

/**
 * Перенос вырезанного в папку проекта. Из этого же проекта - обычный перенос (без правки ссылок:
 * её предлагает окно переноса, когда всё вырезанное - из проекта); снаружи - «принесено», и
 * отмена унесёт обратно. Занятое имя - отказ: переносимое не переименовываем молча.
 */
export const moveIn = async (
  root: string,
  source: string,
  toDirectory: string,
): Promise<PasteResult> => {
  const path = childOf(toDirectory, basename(source))
  const inside = await insideRoot(root, source)

  if (inside !== null) {
    if (inside === path) return null

    const moved = await moveEntry(root, inside, path)

    return moved.ok ? { kind: 'move', from: inside, to: path, references: false } : moved.code
  }

  const directory = placeOf(root, toDirectory, true)
  const target = placeOf(root, path)

  if (!directory || !target) return 'invalidName'
  if (!(await exists(source))) return 'missing'
  if (isWithin(directory, source)) return 'intoItself'
  if (await exists(target)) return 'exists'

  try {
    await relocate(source, target)

    return { kind: 'bring', from: source, path }
  } catch (error) {
    console.warn('[files] не перенеслось в проект:', error)

    return 'failed'
  }
}

/** Имя одного файла, пришедшее данными (браузер, буфер): одна часть пути, без черт. */
const isPlainName = (name: string) => !/[/\\]/.test(name) && childPath('', name) === name.trim()

/**
 * Байты файлом в папке проекта под свободным именем: картинка из буфера (image.png) и файл без
 * пути, брошенный мышью (картинка из браузера под своим именем).
 */
export const writeBytes = async (
  root: string,
  toDirectory: string,
  name: string,
  bytes: Uint8Array,
): Promise<PasteResult> => {
  const directory = placeOf(root, toDirectory, true)

  if (!directory || !isPlainName(name)) return 'invalidName'

  const taken = new Set(await readdir(directory).catch(() => []))
  const path = childOf(toDirectory, copyName(name.trim(), taken))
  const target = placeOf(root, path)

  if (!target) return 'invalidName'

  try {
    await writeFile(target, bytes, { flag: 'wx' })

    return { kind: 'add', path }
  } catch (error) {
    console.warn('[files] файл из байтов не записался:', error)

    return 'failed'
  }
}
