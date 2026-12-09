import type { ReactNode } from 'react'

import type { SecretTarget, SecretEntryView } from '@shared/secrets'

import type { VaultNotice } from '../vault.types'

/** Открытое «глазом» значение; у кода 2FA - до какого момента он верен. */
export type Revealed = { value: string; validUntil: number | null }

export type EntryDetailsProps = {
  entry: SecretEntryView
  /** Скопировано или отказ - подвал окна говорит об этом. */
  onNotice: (notice: VaultNotice) => void
}

/** Открыть, спрятать и скопировать секреты записи (useSecretValues). */
export type SecretValues = {
  shown: Partial<Record<SecretTarget, Revealed>>
  toggle: (target: SecretTarget) => void
  /** Скопировал ли главный процесс: отказ уже сказан подвалу. */
  copy: (target: SecretTarget) => Promise<boolean>
}

export type DetailRowProps = {
  label: string
  /** Подпись моноширинным - имя переменной окружения. */
  monoLabel?: boolean | undefined
  children: ReactNode
  /** Значение в несколько строк (открытая заметка): кнопки - у верха строки, а не посередине. */
  top?: boolean | undefined
  /** Кнопки справа: показать, скопировать. */
  actions?: ReactNode | undefined
}

export type CopyActionProps = {
  label: string
  /** Текст - пишет окно; обещание - пишет главный процесс, false - не вышло. */
  copy: () => string | Promise<boolean>
}

export type SecretRowProps = {
  label: string
  monoLabel?: boolean | undefined
  target: SecretTarget
  values: SecretValues
  /** Многострочное значение (заметка): переносы строк остаются. */
  multiline?: boolean | undefined
}

export type TotpValueProps = { code: string; validUntil: number }

/**
 * Кусок открытого секрета одного рода знаков: цифры и спецсимволы рисуются своими тонами, буквы -
 * цветом текста. at - где кусок начинается в значении (ключ в списке).
 */
export type SecretRun = { kind: 'letter' | 'digit' | 'symbol'; text: string; at: number }

export type RecentUsesProps = { entryId: string }

/** Группы строк записи: вход сверху и остальное под ним (entryGroups). */
export type EntryGroups = { signIn: boolean; other: boolean }

/** Группа строк записи: её значения и секреты, которые открывает «глаз». */
export type EntryRowsProps = { entry: SecretEntryView; values: SecretValues }
