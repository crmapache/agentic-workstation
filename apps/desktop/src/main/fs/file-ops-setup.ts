import { shell } from 'electron'

import type { FavoritesService } from '../favorites/favorites-service'
import type { LocalHistory } from '../history/local-history'
import type { SearchService } from '../search/search-service'
import { SystemFileClipboard } from './file-clipboard'
import { FileOpsService } from './file-ops-service'
import { createTrashPlaces } from './trash-places'

/**
 * Действия с файлами дерева (ADR 0189) - один сервис на IDE: очереди по проекту и журнал отмены
 * живут в нём, второй экземпляр развёл бы порядок переносов и отмену. Собирается вместе с прочими
 * сервисами в index.ts, а каналы окна его только получают. Избранное едет за перенесённым.
 */
export const createFileOps = (
  search: SearchService,
  history: LocalHistory,
  favorites: FavoritesService,
): FileOpsService =>
  new FileOpsService({
    listFiles: (root) => search.listFiles(root),
    trash: createTrashPlaces((absolute) => shell.trashItem(absolute)),
    reveal: (absolute) => shell.showItemInFolder(absolute),
    clipboard: new SystemFileClipboard(),
    history,
    moved: (root, moves) => void favorites.moved(root, moves),
  })
