import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { infoFileOf, recycleBinOf, findInRecycleBin, parseRecycleInfo } from './recycle-bin'

/** Корзина Windows: записи `$I` обеих версий и поиск убранного по ним (ADR 0189). */

/** FILETIME (100 нс с 1601 года) для момента Unix в миллисекундах. */
const filetime = (ms: number) => (BigInt(ms) + 11_644_473_600_000n) * 10_000n

/** Запись `$I` версии 2 (Windows 10+): длина пути в знаках с нулём и путь UTF-16. */
const infoV2 = (original: string, ms: number) => {
  const path = Buffer.from(`${original}\0`, 'utf16le')
  const head = Buffer.alloc(28)

  head.writeBigUInt64LE(2n, 0)
  head.writeBigUInt64LE(123n, 8)
  head.writeBigUInt64LE(filetime(ms), 16)
  head.writeUInt32LE(original.length + 1, 24)

  return Buffer.concat([head, path])
}

/** Запись `$I` версии 1 (Vista - 8.1): путь - 260 знаков с 24-го байта. */
const infoV1 = (original: string, ms: number) => {
  const bytes = Buffer.alloc(24 + 520)

  bytes.writeBigUInt64LE(1n, 0)
  bytes.writeBigUInt64LE(filetime(ms), 16)
  bytes.write(original, 24, 'utf16le')

  return bytes
}

let bin = ''

beforeEach(async () => {
  bin = await mkdtemp(join(tmpdir(), 'recycle-'))
})

afterEach(async () => {
  await rm(bin, { recursive: true, force: true })
})

describe('корзина Windows', () => {
  it('$I версий 1 и 2: исходный путь и время удаления; чужой формат - null', () => {
    const at = Date.UTC(2026, 11, 12, 23, 0, 0)

    expect(parseRecycleInfo(infoV2('C:\\repo\\UI fixes\\a.png', at))).toEqual({
      original: 'C:\\repo\\UI fixes\\a.png',
      deletedAt: at,
    })
    expect(parseRecycleInfo(infoV1('D:\\old\\b.txt', at))).toEqual({
      original: 'D:\\old\\b.txt',
      deletedAt: at,
    })
    expect(parseRecycleInfo(Buffer.from('nope'))).toBeNull()
  })

  it('корзина диска и парная запись $I', () => {
    expect(recycleBinOf('C:\\repo\\a.ts')).toBe('C:\\$Recycle.Bin')
    expect(infoFileOf(join(bin, '$RAB12CD.png'))).toBe(join(bin, '$IAB12CD.png'))
  })

  it('находит свежее убранное с этим путём, без учёта регистра; старое и чужое - мимо', async () => {
    const owner = join(bin, 'S-1-5-21-1')
    const now = Date.now()

    await mkdir(owner)
    await mkdir(join(bin, 'S-1-5-18'), { mode: 0o000 })
    await writeFile(join(owner, '$IOLD.ts'), infoV2('C:\\repo\\a.ts', now - 60_000))
    await writeFile(join(owner, '$INEW.ts'), infoV2('c:\\Repo\\A.ts', now))
    await writeFile(join(owner, '$IOTHER.ts'), infoV2('C:\\repo\\b.ts', now))

    expect(await findInRecycleBin('C:\\repo\\a.ts', now - 5_000, bin)).toBe(join(owner, '$RNEW.ts'))
    expect(await findInRecycleBin('C:\\repo\\c.ts', now - 5_000, bin)).toBeNull()
    expect(await findInRecycleBin('C:\\repo\\a.ts', now - 5_000, join(bin, 'none'))).toBeNull()
  })
})
