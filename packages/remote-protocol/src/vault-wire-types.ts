/**
 * Записи хранилища на телефоне (ADR 0260). Секретных значений здесь нет вовсе - только заполнено ли
 * поле; открытые поля и логин телефон видит, как их видит и ИИ.
 */

/** Своё поле записи: hidden - секрет, его value всегда пусто; filled - значение есть. */
export type VaultFieldWire = {
  id: string
  name: string
  hidden: boolean
  filled: boolean
  value: string
}

/** Переменная записи ключей: имя и есть ли значение. */
export type VaultVarWire = { id: string; name: string; filled: boolean }

export type VaultEntryWire = {
  id: string
  /** project - запись проекта, everywhere - общая на все проекты. */
  scope: string
  /** Папка записи именем; пусто - без папки. */
  folder: string
  /** login, note, env. */
  kind: string
  title: string
  urls: string[]
  username: string
  hasPassword: boolean
  hasTotp: boolean
  hasNote: boolean
  fields: VaultFieldWire[]
  vars: VaultVarWire[]
  /** Что ИИ может с записью: allow, ask, deny. */
  access: string
  /** Когда ИИ подставлял её в последний раз (мс, часы IDE); 0 - не подставлял. */
  usedAt: number
  /**
   * Ждёт человека: ИИ завёл запись без значений (пароля нет, переменная пуста). Телефон ставит
   * такие первыми.
   */
  waiting: boolean
}

/** available false - на компьютере нет связки ключей, вписать некуда. cut - не все влезли в кадр. */
export type VaultWire = { available: boolean; entries: VaultEntryWire[]; cut: boolean }
