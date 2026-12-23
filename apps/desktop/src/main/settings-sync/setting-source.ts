import type { SyncGroup } from '@shared/settings-sync'

/**
 * Настройка для синхронизации: имя и значение JSON. Список - не одно значение, а имя на элемент
 * (`fav/<репозиторий>/<путь>`): добавленное на двух компьютерах складывается, а не затирает друг друга.
 */
export type SettingValue = string | number | boolean | null | object

/** Что стоит здесь: имя → значение. Имени нет - элемента нет. */
export type SettingValues = Record<string, SettingValue>

/** Что поставить: undefined - убрать элемент. */
export type SettingChanges = ReadonlyMap<string, SettingValue | undefined>

/** Одна настройка IDE со стороны синхронизации. Проверяет пришедшее она сама - своим разбором. */
export type SettingSource = {
  group: SyncGroup
  /** Начало имён источника: чужие имена он не трогает. */
  prefix: string
  read: () => SettingValues | Promise<SettingValues>
  apply: (changes: SettingChanges) => Promise<void> | void
  /**
   * Знает ли этот компьютер о настройке. Избранное проекта, которого здесь нет, - не «удалено», а
   * «не наше»: его не ставят и не стирают. Нет - знает всё своё.
   */
  knows?: (name: string) => boolean
  /** Где настройка живёт здесь - папка проекта. Сменилась - сверка этого имени начинается заново. */
  place?: (name: string) => string | undefined
  /** Аккаунта больше нет: убрать приехавшее с ним, что здесь своим так и не стало. */
  leave?: () => Promise<void> | void
}

/** Части имени после начала: `sound/volume/turnDone` → ['volume', 'turnDone']. */
export const nameParts = (name: string, prefix: string): string[] =>
  name.slice(prefix.length).split('/')

/** Поля объекта настройками: `<prefix><поле>` → значение. */
export const fieldsAsValues = <T extends object>(
  prefix: string,
  value: T,
  names: readonly (keyof T & string)[],
): SettingValues =>
  Object.fromEntries(names.map((name) => [`${prefix}${name}`, value[name] as SettingValue]))

/** Пришедшие поля объекта патчем: удалённого у поля не бывает, такое пропускается. */
export const patchOf = (
  changes: SettingChanges,
  prefix: string,
  names: readonly string[],
): Record<string, SettingValue> =>
  Object.fromEntries(
    [...changes].flatMap(([name, value]) => {
      const field = name.startsWith(prefix) ? name.slice(prefix.length) : ''

      return value !== undefined && names.includes(field) ? [[field, value]] : []
    }),
  )
