import { basename } from 'node:path'

import { readRemote } from '../git/git-origin'

/**
 * Чья запись облачной книги - хранилища (ADR 0168) или артефактов (ADR 0282). Путь папки на каждом
 * компьютере свой, поэтому проект узнаётся так же, как доска трекера: по адресу origin в git, Home -
 * отметкой дома, без git - по имени папки. Ключ лежит в самой записи: другой компьютер найдёт её у
 * своей копии проекта без привязок. Два разных проекта без git с одним именем папки по ключу не
 * различить: хранилище с этим живёт, артефакты сверяют ещё и путь.
 */

/** Ключ места Home. */
export const HOME_PLACE = 'home'

const FOLDER_PLACE = 'folder:'

/** Место узнано только по имени папки: другая папка с тем же именем дала бы тот же ключ. */
export const isFolderPlace = (place: string): boolean => place.startsWith(FOLDER_PLACE)

/** Ключ места по origin, дому и имени папки - чистая часть, с тестом. */
export const placeKeyOf = (remote: string | null, home: boolean, rootPath: string): string =>
  home
    ? HOME_PLACE
    : remote
      ? `remote:${remote}`
      : `${FOLDER_PLACE}${basename(rootPath).toLowerCase()}`

/** Как долго помнить origin папки: его меняют редко, а спрашивается он на каждый вызов ИИ. */
const REMOTE_TTL_MS = 60_000

/** Ключи мест по путям проектов, с памятью на origin. */
export class ProjectPlaces {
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
