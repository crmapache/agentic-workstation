import type { SecretsCode, SecretScope, SecretFolderView } from '@shared/secrets'
import { SECRET_LIMITS } from '@shared/secrets'

import { HOME_PLACE } from '../workspace/project-places'
import type { SecretEntry, SecretFolder } from './secret-records'

/**
 * Папки хранилища: чистая часть, с тестом. Папка плоская и живёт в одном месте (проект или
 * Home); запись встаёт только в папку своего места. Удалённая папка и папка другого места для
 * записи значат «без папки»: так запись не теряется, если папку удалили или запись перенесли на
 * другом компьютере.
 */

/** Место записи или папки по разделу формы: «везде» - Home. */
export const placeOfScope = (scope: SecretScope, place: string): string =>
  scope === 'everywhere' ? HOME_PLACE : place

/** Живые папки этих мест по алфавиту. */
export const liveFolders = (folders: readonly SecretFolder[], places: readonly string[]) =>
  folders
    .filter((folder) => !folder.deleted && places.includes(folder.place))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

/** Папка записи среди живых: того же места, иначе null. */
export const folderOfEntry = (
  entry: Pick<SecretEntry, 'folder' | 'place'>,
  folders: ReadonlyMap<string, SecretFolder>,
): SecretFolder | null => {
  const folder = entry.folder ? folders.get(entry.folder) : undefined

  return folder && folder.place === entry.place ? folder : null
}

/** Имя папки из формы: без пробелов по краям; пустое или длиннее предела - отказ. */
export const folderNameOf = (
  name: string,
): { ok: true; name: string } | { ok: false; code: SecretsCode } => {
  const trimmed = name.trim()

  return trimmed && trimmed.length <= SECRET_LIMITS.folderName
    ? { ok: true, name: trimmed }
    : { ok: false, code: 'folderName' }
}

/** Живая папка с таким именем в месте, без учёта регистра; except - сама переименуемая. */
export const folderNamed = (
  folders: readonly SecretFolder[],
  place: string,
  name: string,
  except: string | null = null,
): SecretFolder | null => {
  const wanted = name.trim().toLowerCase()

  return (
    folders.find(
      (folder) =>
        folder.id !== except && folder.place === place && folder.name.toLowerCase() === wanted,
    ) ?? null
  )
}

/** Папка для окна. */
export const folderViewOf = (folder: SecretFolder): SecretFolderView => ({
  id: folder.id,
  scope: folder.place === HOME_PLACE ? 'everywhere' : 'project',
  name: folder.name,
})
