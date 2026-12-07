import { basename } from 'node:path'

import { readRemote } from '../tracker/tracker-spaces'

/**
 * Чья запись хранилища (ADR 0168). Путь папки на каждом компьютере свой, поэтому проект
 * узнаётся так же, как доска трекера: по адресу origin в git, Home - отметкой дома, без git - по
 * имени папки. Ключ лежит в самой записи: другой компьютер найдёт её у своей копии проекта без
 * привязок. Два разных проекта без git с одним именем папки делят записи - цена простоты.
 */

/** Ключ мест Home: его записи видны во всех проектах. */
export const HOME_PLACE = 'home'

/** Ключ места по origin, дому и имени папки - чистая часть, с тестом. */
export const placeKeyOf = (remote: string | null, home: boolean, rootPath: string): string =>
  home ? HOME_PLACE : remote ? `remote:${remote}` : `folder:${basename(rootPath).toLowerCase()}`

/** Как долго помнить origin папки: его меняют редко, а спрашивается он на каждый вызов ИИ. */
const REMOTE_TTL_MS = 60_000

/** Ключи мест по путям проектов, с памятью на origin. */
export class SecretPlaces {
  private readonly remotes = new Map<string, { remote: string | null; at: number }>()

  constructor(
    /** Путь Home этого компьютера. */
    private readonly homePath: () => string,
    private readonly now: () => number = Date.now,
    private readonly remoteOf: (rootPath: string) => Promise<string | null> = readRemote,
  ) {}

  isHome(rootPath: string): boolean {
    return rootPath === this.homePath()
  }

  async keyOf(rootPath: string): Promise<string> {
    if (this.isHome(rootPath)) return HOME_PLACE

    const known = this.remotes.get(rootPath)

    if (known && this.now() - known.at < REMOTE_TTL_MS)
      return placeKeyOf(known.remote, false, rootPath)

    const remote = await this.remoteOf(rootPath)

    this.remotes.set(rootPath, { remote, at: this.now() })

    return placeKeyOf(remote, false, rootPath)
  }
}
