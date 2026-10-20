import { mkdir, access, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { shell } from 'electron'

import type { StatsImageOutcome } from '@shared/claude-stats'

/** Картинка статистики - PNG, и ничего больше: потолок, чтобы окно не прислало гигабайт. */
const MAX_IMAGE_BYTES = 40 * 1024 * 1024

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47])

/** Имя из окна - только имя: разделители, точки в начале и лишнее срезаются. */
const safeName = (name: string): string =>
  name
    .replace(/\.png$/i, '')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'statistics'

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  )

/**
 * Картинки вкладки статистики - в Загрузки, как в ACC: одно нажатие, без диалога. Имя
 * занято - «-2», «-3». Показать в Finder можно только последнюю сохранённую: окно путей не
 * называет.
 */
export class StatsImages {
  private last: string | null = null

  constructor(private readonly dir: () => string) {}

  async save(name: string, base64: string): Promise<StatsImageOutcome> {
    const bytes = Buffer.from(base64, 'base64')

    if (bytes.length > MAX_IMAGE_BYTES || !bytes.subarray(0, 4).equals(PNG_SIGNATURE)) {
      throw new Error('Не картинка PNG')
    }

    try {
      const dir = this.dir()
      const base = safeName(name)
      let path = join(dir, `${base}.png`)

      for (let copy = 2; await exists(path); copy += 1) path = join(dir, `${base}-${copy}.png`)

      await mkdir(dir, { recursive: true })
      await writeFile(path, bytes)
      this.last = path

      return { ok: true, path }
    } catch (error) {
      console.warn('[stats] картинка не записалась:', (error as Error).name)

      return { ok: false, reason: 'write-failed' }
    }
  }

  /** Последняя сохранённая - в Finder. */
  reveal(): void {
    if (this.last) shell.showItemInFolder(this.last)
  }
}
