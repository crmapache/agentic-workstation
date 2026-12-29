import { rm, stat, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'

import { emptyRoot } from './host/empty-dirs'

/** Процессы отозванного ключа гаснут за секунды; профиль под живым процессом не стереть. */
const DYING_MS = 10_000

/** Журнал старше уходит: гость держит свой целиком и привезёт его снова, если продолжит чат. */
const JOURNAL_DAYS = 30

const DAY_MS = 24 * 60 * 60_000

/** Где у профиля лежат журналы разговоров - единственное, что в нём растёт. */
const JOURNALS = [join('claude', 'projects'), join('codex', 'sessions'), join('kimi', 'sessions')]

const remove = (path: string): Promise<void> =>
  rm(path, { recursive: true, force: true }).catch((error: unknown) => {
    console.warn('[sharing] профиль гостя не удалился', error)
  })

const dropOld = async (dir: string, before: number): Promise<void> => {
  const names = await readdir(dir, { recursive: true }).catch(() => [])

  for (const name of names) {
    const info = await stat(join(dir, name)).catch(() => null)

    if (info?.isFile() && info.mtimeMs < before) await remove(join(dir, name))
  }
}

/** Чистые профили гостей у хозяина: по папке на ключ, пока ключ жив. */
export class GuestHomes {
  constructor(private readonly root: string) {}

  /** Ключ отозван: со входом, журналами и временным гостя здесь больше делать нечего. */
  forget = (keyId: string): void => {
    const home = join(this.root, keyId)
    const timer = setTimeout(() => {
      void this.drop(home)
    }, DYING_MS)

    timer.unref()
  }

  /** Старт IDE: профили ключей, которых больше нет (закрыли сразу после отзыва), и старые журналы. */
  async sweep(known: ReadonlySet<string>): Promise<void> {
    for (const name of await readdir(this.root).catch(() => [])) {
      const home = join(this.root, name)

      if (!known.has(name)) {
        await this.drop(home)
      } else {
        for (const dir of JOURNALS) {
          await dropOld(join(home, dir), Date.now() - JOURNAL_DAYS * DAY_MS)
        }
      }
    }
  }

  /** Профиль и пустые папки его процессов: они лежат отдельно, по хешу настоящего пути профиля. */
  private async drop(home: string): Promise<void> {
    const real = await realpath(home).catch(() => null)

    if (!real) return

    await remove(emptyRoot(real))
    await remove(real)
  }
}
