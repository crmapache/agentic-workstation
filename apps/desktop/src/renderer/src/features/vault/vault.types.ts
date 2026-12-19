import type { LucideIcon } from 'lucide-react'

import type { SecretsCode, SecretScope, SecretEntryView, SecretFolderView } from '@shared/secrets'

import type { PlaqueTone } from '@agentic-workstation/ui/IconPlaque.types'

/** Как выглядит значок записи: глиф и тон плашки. */
export type IconLook = { icon: LucideIcon; tone: PlaqueTone }

/** Куда встаёт новая запись: раздел и папка, из которой её начали (кнопка «+» у папки). */
export type EntryPlace = { scope: SecretScope; folder: string | null }

/**
 * Какое окно открыто на виде Vault: запись (чтение и правка), новая, имя папки (новой - id
 * null) или вопрос перед удалением папки. Путь проекта - чтобы окно, открытое в одном проекте,
 * не встало поверх другого.
 */
export type VaultPanel =
  | { kind: 'entry'; projectPath: string; id: string }
  | { kind: 'new'; projectPath: string; place: EntryPlace | null }
  | { kind: 'folder'; projectPath: string; scope: SecretScope; id: string | null }
  | { kind: 'deleteFolder'; projectPath: string; id: string }

/** Папка раздела с записями под поиск. */
export type FolderGroup = { folder: SecretFolderView; entries: SecretEntryView[] }

/** Раздел страницы: папки по алфавиту и записи без папки. */
export type SectionGroups = { folders: FolderGroup[]; loose: SecretEntryView[] }

/** Что сказать в подвале окна записи: секрет в буфере до clearsAt или отказ главного процесса. */
export type VaultNotice =
  { kind: 'copied'; clearsAt: number } | { kind: 'failed'; code: SecretsCode }

/** Итог действия над записью: удалось или код отказа, на который у окна есть текст. */
export type VaultResult = { ok: true; id: string | null } | { ok: false; code: SecretsCode }
