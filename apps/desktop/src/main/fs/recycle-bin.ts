import { readdir, readFile } from 'node:fs/promises'
import { join, win32, dirname, basename } from 'node:path'

/**
 * Корзина Windows: shell.trashItem не говорит, куда положил убранное, а отмене удаления нужно
 * именно это. Корзина у каждого диска своя - `X:\$Recycle.Bin\<SID пользователя>\`: убранное
 * лежит там под именем `$R<код><расширение>`, а рядом `$I<тот же код><расширение>` - где оно
 * лежало и когда его убрали. По `$I` его и находим; вернуть - перенести `$R` на место и стереть
 * `$I`, ровно как делает «Восстановить» Проводника.
 */

/** Что записано в `$I`: исходный путь и время удаления (мс эпохи Unix). */
export type RecycleInfo = { original: string; deletedAt: number }

/** Разница эпох FILETIME (1601) и Unix (1970) в миллисекундах. */
const FILETIME_EPOCH_MS = 11_644_473_600_000n

/** Версия 1 (Vista - 8.1): путь - 260 знаков UTF-16 подряд с 24-го байта. */
const V1_PATH_BYTES = 520

/**
 * Разбор `$I`. Формат: версия (8 байт), размер (8), время удаления FILETIME (8), дальше путь:
 * у версии 2 (Windows 10+) - длина в знаках (4 байта) и путь, у версии 1 - 260 знаков.
 * Не тот формат - null.
 */
export const parseRecycleInfo = (bytes: Buffer): RecycleInfo | null => {
  if (bytes.length < 28) return null

  const version = bytes.readBigUInt64LE(0)
  const deletedAt = Number(bytes.readBigUInt64LE(16) / 10_000n - FILETIME_EPOCH_MS)
  const text = (from: number, to: number) =>
    bytes.toString('utf16le', from, Math.min(to, bytes.length)).split('\0')[0] ?? ''

  if (version === 2n) {
    const length = bytes.readUInt32LE(24)

    return { original: text(28, 28 + length * 2), deletedAt }
  }
  if (version === 1n) return { original: text(24, 24 + V1_PATH_BYTES), deletedAt }

  return null
}

/** Путь Windows без учёта регистра и вида черты: так их сравнивает сама система. */
const sameWindowsPath = (left: string, right: string) =>
  win32.normalize(left).toLowerCase() === win32.normalize(right).toLowerCase()

/** Парный `$I` для убранного `$R…`. */
export const infoFileOf = (place: string): string =>
  join(dirname(place), `$I${basename(place).slice(2)}`)

/** Корзина диска, где лежал путь: `X:\$Recycle.Bin`. */
export const recycleBinOf = (absolute: string): string =>
  win32.join(win32.parse(absolute).root, '$Recycle.Bin')

/**
 * Куда корзина положила absolute: свежий (не раньше since) `$R` с этим исходным путём; null -
 * не нашли (диск без корзины - сетевой, флешка FAT; чужая папка SID не читается - и не надо).
 */
export const findInRecycleBin = async (
  absolute: string,
  since: number,
  bin = recycleBinOf(absolute),
): Promise<string | null> => {
  const owners = await readdir(bin).catch(() => [])
  let found: { place: string; deletedAt: number } | null = null

  for (const owner of owners) {
    const folder = join(bin, owner)
    const names = await readdir(folder).catch(() => [])

    for (const name of names.filter((entry) => entry.startsWith('$I'))) {
      const info = parseRecycleInfo(await readFile(join(folder, name)).catch(() => Buffer.alloc(0)))

      // Запас в секунду: часы файловой системы и Date.now() расходятся на доли секунды.
      if (!info || info.deletedAt < since - 1000 || !sameWindowsPath(info.original, absolute))
        continue
      if (found && found.deletedAt >= info.deletedAt) continue

      found = { place: join(folder, `$R${name.slice(2)}`), deletedAt: info.deletedAt }
    }
  }

  return found?.place ?? null
}
